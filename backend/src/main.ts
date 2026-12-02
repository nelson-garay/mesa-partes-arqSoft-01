/**
 * Punto de entrada del backend (T043). Solo arma la configuración, el pool, la unidad de
 * trabajo, Redis y pg-boss, junta los módulos y registra los middlewares comunes en el orden de
 * contracts/api-publica-modulos.md. Los workers de pg-boss corren en este mismo proceso.
 */
import { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { createClient } from 'redis';
import { crearModuloAdministracion } from './modules/administracion/index.js';
import { crearModuloHistorial } from './modules/historial/index.js';
import { cargarConfig } from './shared/config.js';
import { crearPool } from './shared/db/pool.js';
import { UnidadDeTrabajoPg } from './shared/db/unidad-de-trabajo.js';
import { RUTAS_REDACTADAS, crearApp } from './shared/http/app.js';
import { crearRequerirRol } from './shared/http/autorizacion.middleware.js';
import { proteccionCsrf } from './shared/http/csrf.middleware.js';
import { relojDelSistema } from './shared/reloj.js';

const config = cargarConfig();
const logger = pino({
  level: config.nivelRegistro,
  redact: { paths: RUTAS_REDACTADAS, censor: '[oculto]' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

const pool = crearPool({
  servidor: config.db.servidor,
  puerto: config.db.puerto,
  nombre: config.db.nombre,
  usuario: 'app_mesa_partes',
  clave: config.db.claveApp,
});
pool.on('error', (error) =>
  logger.error({ err: error }, 'Error en una conexión inactiva del pool'),
);
const uow = new UnidadDeTrabajoPg(pool, logger);

// Redis es una caché prescindible (ADR-006): si no responde, el sistema sigue con PostgreSQL.
const redis = createClient({
  url: config.redisUrl,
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

const historial = crearModuloHistorial({
  pool,
  uow,
  rutaAncla: config.historial.anclaRuta,
  logger,
});

const requerirRol = crearRequerirRol(async ({ usuario, metodo, ruta, rolesPermitidos }) => {
  await historial.registrarEvento({
    actor: {
      tipo: 'USUARIO',
      id: usuario.id,
      nombreUsuario: usuario.nombreUsuario,
      rol: usuario.rol,
      areaId: usuario.areaId,
      areaNombre: usuario.areaNombre,
    },
    accion: 'ACCESO_DENEGADO',
    entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
    detalle: { metodo, ruta, rolesPermitidos, rolActual: usuario.rol },
  });
}, logger);

const administracion = await crearModuloAdministracion({
  pool,
  uow,
  historial,
  reloj: relojDelSistema,
  logger,
  contrasena: config.contrasena,
  requerirRol,
});

const app = crearApp({
  logger,
  configurar(app) {
    // CSRF una sola vez y de forma global, antes de las rutas (T043, research D2).
    app.use('/api/v1', proteccionCsrf(config.origenPermitido));
    // Autenticación y cambio obligatorio de contraseña: US1 (T063, T065).
    app.use('/api/v1', administracion.rutas);
  },
});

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
