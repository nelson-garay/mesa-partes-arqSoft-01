/**
 * Comando `sembrar-perf` (T127): usuarios para la prueba de rendimiento con k6 (SC-007).
 *
 *   docker compose --env-file .env --env-file perf/.env.k6 up -d
 *   docker compose exec -T backend npm run --silent sembrar-perf > perf/credenciales.json
 *
 * Crea 30 operadores y 5 administradores de prueba en el área inicial y, para la 003, 15 usuarios
 * de área y 5 de Dirección en dos áreas de prueba nuevas (`perf.area.*`, `perf.dir.*`), con
 * contraseñas aleatorias y sin cambio pendiente, y escribe las credenciales en JSON por la salida estándar
 * (los avisos van a la salida de errores). Se niega a correr si PERF_SIEMBRA no vale 1.
 * `perf/credenciales.json` no se versiona.
 */
import { pino } from 'pino';
import { crearModuloAdministracion } from '../src/modules/administracion/index.js';
import { crearConsultaAcceso } from '../src/modules/derivacion/index.js';
import { crearModuloHistorial } from '../src/modules/historial/index.js';
import { cargarConfig } from '../src/shared/config.js';
import { crearPool } from '../src/shared/db/pool.js';
import { UnidadDeTrabajoPg } from '../src/shared/db/unidad-de-trabajo.js';
import { relojDelSistema } from '../src/shared/reloj.js';

const config = cargarConfig();
if (!config.perfSiembra) {
  console.error('sembrar-perf solo corre con PERF_SIEMBRA=1 (perf/.env.k6). No se creó nada.');
  process.exit(1);
}

// La salida estándar es solo el JSON de las credenciales.
const logger = pino({ level: 'warn' }, pino.destination(2));
const pool = crearPool(
  {
    servidor: config.db.servidor,
    puerto: config.db.puerto,
    nombre: config.db.nombre,
    usuario: 'app_mesa_partes',
    clave: config.db.claveApp,
    maximo: 2,
  },
  logger,
);

let codigoSalida = 0;
try {
  const uow = new UnidadDeTrabajoPg(pool, logger);
  const historial = crearModuloHistorial({
    pool,
    uow,
    rutaAncla: config.historial.anclaRuta,
    logger,
  });
  const acceso = crearConsultaAcceso(pool);
  const administracion = await crearModuloAdministracion({
    pool,
    uow,
    historial,
    reloj: relojDelSistema,
    logger,
    contrasena: config.contrasena,
    sesion: config.sesion,
    bloqueo: config.bloqueo,
    perfSiembra: config.perfSiembra,
    derivacionesPendientes: { contar: (areaId) => acceso.contarPendientesDeAccion(areaId) },
  });
  const credenciales = await administracion.sembrarUsuariosPerf({
    operadores: 30,
    administradores: 5,
    // 003 (SC-008): 15 usuarios de área y 5 de Dirección, cada grupo en un área de prueba nueva.
    usuariosArea: 15,
    direccion: 5,
  });
  process.stdout.write(`${JSON.stringify(credenciales, null, 2)}\n`);
  console.error(
    `Sembrados ${credenciales.operadores.length} operadores, ${credenciales.administradores.length} administradores, ${credenciales.usuariosArea.length} usuarios de área y ${credenciales.direccion.length} de Dirección (de prueba).`,
  );
} catch (error) {
  codigoSalida = 1;
  console.error('No se pudo sembrar los usuarios de prueba:', (error as Error).message);
} finally {
  await pool.end();
}
process.exit(codigoSalida);
