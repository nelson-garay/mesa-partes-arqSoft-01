/**
 * Composición de la API (T043, T065): une los módulos y registra los middlewares comunes en el
 * orden de contracts/api-publica-modulos.md. La usan main.ts (con pg-boss, Redis y el servidor)
 * y las pruebas de integración y de contrato (con la misma composición, sin servidor).
 *
 *   helmet → pino-http → JSON → contexto → /salud → CSRF → POST /sesion → autenticación
 *   → cambio obligatorio de contraseña → rutas de los módulos → 404 → errores
 */
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import { crearModuloAdministracion } from './modules/administracion/index.js';
import {
  crearCompuertaExpediente,
  crearSeguimientoPublico,
  crearConsultaAcceso,
  crearConsultaDocumentos,
  crearModuloDerivacion,
} from './modules/derivacion/index.js';
import { crearModuloHistorial, type ModuloHistorial } from './modules/historial/index.js';
import { crearModuloConsulta } from './modules/consulta/index.js';
import { crearModuloReportes } from './modules/reportes/index.js';
import { crearModuloNotificaciones } from './modules/notificaciones/index.js';
import {
  crearDocumentosSubsanacion,
  crearModuloObservaciones,
  crearObservacionesPublicas,
} from './modules/observaciones/index.js';
import { crearModuloRecepcion, INSTITUCION } from './modules/recepcion/index.js';
import {
  crearDocumentosRespuesta,
  crearModuloRespuestas,
  crearRespuestasDelArea,
  crearRespuestasPublicas,
} from './modules/respuestas/index.js';
import type { AlmacenCache } from './shared/cache.js';
import type { Config } from './shared/config.js';
import { UnidadDeTrabajoPg } from './shared/db/unidad-de-trabajo.js';
import { crearApp } from './shared/http/app.js';
import { autenticacion } from './shared/http/autenticacion.middleware.js';
import { crearRequerirRol } from './shared/http/autorizacion.middleware.js';
import { cambioContrasenaObligatorio } from './shared/http/cambio-contrasena.middleware.js';
import { proteccionCsrf } from './shared/http/csrf.middleware.js';
import { relojDelSistema, type Reloj } from './shared/reloj.js';

export interface DependenciasAplicacion {
  config: Config;
  pool: pg.Pool;
  logger: Logger;
  reloj?: Reloj;
  /** pg-boss ya iniciado (main.ts). Sin él, la verificación a pedido no está disponible. */
  tareas?: PgBoss;
  /** Sondeo del consumidor de pg-boss, en segundos (las pruebas lo acortan). */
  sondeoTareasSegundos?: number;
  /** Caché del catálogo (Redis, ADR-006). Sin ella se lee siempre de PostgreSQL. */
  cache?: AlmacenCache;
  /** Raíz del volumen `archivos` (por defecto /datos); las pruebas usan un directorio temporal. */
  raizArchivos?: string;
}

export async function construirAplicacion(deps: DependenciasAplicacion) {
  const { config, pool, logger } = deps;
  const reloj = deps.reloj ?? relojDelSistema;
  const uow = new UnidadDeTrabajoPg(pool, logger);

  // FR-015: todo acceso denegado por el rol queda en el historial. `requerirRol` registra con el
  // Historial y el Historial lo usa en sus rutas: se resuelve con una referencia diferida.
  const diferido: { historial?: ModuloHistorial } = {};
  const requerirRol = crearRequerirRol(async ({ usuario, metodo, ruta, rolesPermitidos }) => {
    if (!diferido.historial) throw new Error('El Historial aún no está listo');
    await diferido.historial.registrarEvento({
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

  const historial = crearModuloHistorial({
    pool,
    uow,
    rutaAncla: config.historial.anclaRuta,
    logger,
    reloj,
    requerirRol,
    ...(deps.tareas ? { tareas: deps.tareas } : {}),
    cronVerificacion: config.historial.verificacionCron,
    ...(deps.sondeoTareasSegundos === undefined
      ? {}
      : { sondeoTareasSegundos: deps.sondeoTareasSegundos }),
  });
  diferido.historial = historial;

  // ADR-015: la consulta de acceso solo necesita el pool y se crea antes que los módulos que la
  // usan por sus propios puertos (así no hay ciclos con Derivación).
  const acceso = crearConsultaAcceso(pool);

  const administracion = await crearModuloAdministracion({
    pool,
    uow,
    historial,
    reloj,
    logger,
    contrasena: config.contrasena,
    sesion: config.sesion,
    bloqueo: config.bloqueo,
    requerirRol,
    ...(deps.cache ? { cache: deps.cache } : {}),
    derivacionesPendientes: { contar: (areaId) => acceso.contarPendientesDeAccion(areaId) },
  });

  // 002: Notificaciones (correo por SMTP con pg-boss) y Recepción (T047, T057).
  const notificaciones = crearModuloNotificaciones({
    pool,
    uow,
    historial,
    logger,
    reloj,
    ...(deps.tareas ? { tareas: deps.tareas } : {}),
    correo: config.correo,
    claveCifrado: config.notificaciones.claveCifrado,
    concurrencia: config.notificaciones.concurrencia,
    reintentos: {
      limite: config.notificaciones.reintentos,
      esperaSegundos: config.notificaciones.esperaSegundos,
      esperaMaximaSegundos: config.notificaciones.esperaMaximaSegundos,
    },
    ...(deps.sondeoTareasSegundos === undefined
      ? {}
      : { sondeoSegundos: deps.sondeoTareasSegundos }),
  });
  const recepcion = await crearModuloRecepcion({
    pool,
    uow,
    historial,
    catalogo: administracion.catalogo,
    notificaciones,
    usuarios: administracion.usuarios,
    config: config.recepcion,
    argon2: config.contrasena.argon2,
    logger,
    reloj,
    requerirRol,
    ...(deps.tareas ? { tareas: deps.tareas } : {}),
    ...(deps.sondeoTareasSegundos === undefined
      ? {}
      : { sondeoTareasSegundos: deps.sondeoTareasSegundos }),
    ...(deps.raizArchivos ? { raizArchivos: deps.raizArchivos } : {}),
    // 003 (FR-026): la misma consulta de acceso decide las descargas de Mesa de Partes.
    accesoDocumentos: acceso,
    // 003 (FR-033): la verificación semanal también comprueba los documentos de derivación.
    // 005 (FR-027): y los de respuesta, para que no se informen como huérfanos.
    // FR-027 (004): los documentos de subsanación se verifican y no se informan como huérfanos.
    documentosExternos: [
      crearConsultaDocumentos(pool),
      crearDocumentosRespuesta(pool),
      crearDocumentosSubsanacion(pool),
    ],
  });
  const derivacion = crearModuloDerivacion({
    pool,
    uow,
    historial,
    recepcion,
    areas: administracion.areas,
    usuarios: administracion.usuarios,
    politica: config.derivacion,
    // 005 (FR-020): el archivo y la regla «haber respondido antes», por un puerto de Respuestas.
    archivo: config.archivo,
    respuestas: crearRespuestasDelArea(pool),
    requerirRol,
    subida: recepcion.subidaPersonal,
    reloj,
  });
  // 005 (contracts/api-publica-modulos.md): Respuestas y, al final, Consulta (es una hoja).
  const respuestas = crearModuloRespuestas({
    pool,
    uow,
    historial,
    recepcion,
    notificaciones,
    usuarios: administracion.usuarios,
    // ADR-015: Derivación es dueña del bloqueo y de la regla de acceso; Respuestas solo los
    // recibe por sus propios puertos.
    compuerta: crearCompuertaExpediente(pool),
    acceso,
    politica: config.respuestas,
    requerirRol,
    subida: recepcion.subidaPersonal,
    reloj,
  });
  // 004 (contracts/api-publica-modulos.md §1): Observaciones se crea después de Respuestas y antes de
  // Consulta. Derivación sigue siendo dueña del bloqueo y de la regla de acceso (ADR-015, ADR-027).
  const observaciones = crearModuloObservaciones({
    pool,
    uow,
    historial,
    recepcion,
    notificaciones,
    compuerta: crearCompuertaExpediente(pool),
    acceso,
    politica: config.observaciones,
    requerirRol,
    reloj,
  });
  const consulta = await crearModuloConsulta({
    pool,
    uow,
    historial,
    recepcion,
    administracion,
    // ADR-015: Derivación y Respuestas entregan sus hechos por puertos que declara Consulta.
    seguimiento: crearSeguimientoPublico(pool),
    respuestas: crearRespuestasPublicas(pool),
    // 004 (ADR-025, ADR-028): la observación vigente y la subsanación llegan por puertos de Consulta.
    observaciones: crearObservacionesPublicas(pool, {
      documentosPresentados: recepcion.expedientes.documentosPresentados,
    }),
    subsanaciones: observaciones.subsanaciones,
    subsanacion: {
      maximoArchivos: config.observaciones.maxArchivos,
      envioMaximoMb: config.recepcion.envioMaximoMb,
    },
    limites: config.consulta,
    argon2: config.contrasena.argon2,
    secretoHmac: config.recepcion.secretoVerificacion,
    ...(deps.tareas ? { tareas: deps.tareas } : {}),
    ...(deps.sondeoTareasSegundos === undefined
      ? {}
      : { sondeoTareasSegundos: deps.sondeoTareasSegundos }),
  });
  // 007: Reportes es una hoja, se crea al final. Lee sus tablas con su propio SQL de solo lectura (ADR-018);
  // lo ajeno (el nombre de un área) le llega por un puerto estructural, no por un import (FR-022).
  const reportes = crearModuloReportes({
    pool,
    reloj,
    requerirRol,
    areas: {
      nombreDe: async (areaId) => (await administracion.areas.obtener(areaId))?.nombre ?? null,
    },
    // Fase 4 (ADR-022, T063; enganche reversible: borrar este bloque quita el informe PDF): el evento
    // del informe se anexa por el puerto del Historial y la institución llega inyectada (H).
    historial: { registrar: (evento) => historial.registrarEvento(evento) },
    institucion: INSTITUCION,
  });

  const app = crearApp({
    logger,
    configurar(app) {
      // CSRF una sola vez y de forma global, antes de las rutas (T043, research D2).
      app.use('/api/v1', proteccionCsrf(config.origenPermitido));
      app.use('/api/v1', administracion.rutasPublicas);
      // Portal público sin sesión (002): ANTES de la autenticación; nunca lee la sesión (D12).
      app.use('/api/v1', recepcion.rutasPublicas);
      app.use('/api/v1', consulta.rutasPublicas);
      app.use('/api/v1', autenticacion(administracion.verificadorSesion));
      app.use('/api/v1', cambioContrasenaObligatorio());
      app.use('/api/v1', administracion.rutas);
      app.use('/api/v1', historial.rutas);
      app.use('/api/v1', recepcion.rutas);
      app.use('/api/v1', derivacion.rutas);
      app.use('/api/v1', respuestas.rutas);
      app.use('/api/v1', observaciones.rutas);
      app.use('/api/v1', reportes.rutas);
    },
  });

  return {
    app,
    uow,
    historial,
    administracion,
    notificaciones,
    recepcion,
    derivacion,
    respuestas,
    observaciones,
    consulta,
    reportes,
  };
}
