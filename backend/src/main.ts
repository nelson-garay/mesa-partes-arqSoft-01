/**
 * Punto de entrada del backend (T043). Solo arma la configuración, el pool, Redis y pg-boss,
 * compone la API con `construirAplicacion` (src/aplicacion.ts) y la pone a escuchar. Los
 * workers de pg-boss corren en este mismo proceso.
 */
import { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { createClient } from 'redis';
import { construirAplicacion } from './aplicacion.js';
import { cargarConfig } from './shared/config.js';
import { crearPool } from './shared/db/pool.js';
import { RUTAS_REDACTADAS } from './shared/http/app.js';

const config = cargarConfig();
const logger = pino({
  level: config.nivelRegistro,
  redact: { paths: RUTAS_REDACTADAS, censor: '[oculto]' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

const pool = crearPool(
  {
    servidor: config.db.servidor,
    puerto: config.db.puerto,
    nombre: config.db.nombre,
    usuario: 'app_mesa_partes',
    clave: config.db.claveApp,
  },
  logger,
);

// Redis es una caché prescindible (ADR-006): si no responde, el sistema sigue con PostgreSQL.
// Sin cola de comandos mientras no hay conexión: así una caché caída falla de inmediato y la
// lectura va a PostgreSQL en lugar de esperar a que Redis vuelva.
const redis = createClient({
  url: config.redisUrl,
  disableOfflineQueue: true,
  socket: { reconnectStrategy: (intentos) => Math.min(intentos * 500, 5_000) },
});
redis.on('error', (error: unknown) => logger.warn({ err: error }, 'Redis no disponible'));
redis
  .connect()
  .catch((error: unknown) => logger.warn({ err: error }, 'No se pudo conectar a Redis'));

// Tareas en segundo plano (pg-boss, ADR-008), en el esquema `pgboss` del rol de la aplicación.
const tareas = new PgBoss({
  host: config.db.servidor,
  port: config.db.puerto,
  database: config.db.nombre,
  user: 'app_mesa_partes',
  password: config.db.claveApp,
  schema: 'pgboss',
  // El esquema ya existe (postgres/initdb/01-roles.sh) con este rol como dueño. Crearlo
  // exigiría CREATE sobre la base, un permiso que la aplicación no tiene (research D4).
  createSchema: false,
});
tareas.on('error', (error: unknown) => logger.error({ err: error }, 'Error en pg-boss'));
await tareas.start();

const { app, historial, notificaciones, recepcion, consulta } = await construirAplicacion({
  config,
  pool,
  logger,
  tareas,
  cache: redis,
});
// Verificación diaria del historial y consumidor de pg-boss, en este mismo proceso (research D3).
await historial.registrarTareas();
// Envío de correos con reintentos (002, research D7) y tareas de Recepción, en este proceso.
await notificaciones.registrarTareas();
await recepcion.registrarTareas();
// Limpieza horaria de los contadores de la consulta pública (005, research D2).
await consulta.registrarTareas();

const servidor = app.listen(config.puerto, () => {
  logger.info({ puerto: config.puerto }, 'API de Mesa de Partes escuchando');
});

let cerrando = false;
async function cerrar(senal: string): Promise<void> {
  if (cerrando) return;
  cerrando = true;
  logger.info({ senal }, 'Cerrando la API');
  servidor.close();
  await Promise.allSettled([tareas.stop({ graceful: true }), redis.quit()]);
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => void cerrar('SIGTERM'));
process.on('SIGINT', () => void cerrar('SIGINT'));
