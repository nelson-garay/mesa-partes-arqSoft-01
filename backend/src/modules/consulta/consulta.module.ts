/**
 * Raíz de composición del módulo Consulta (T011, T066; contracts/api-publica-modulos.md): el
 * seguimiento público del expediente con código y clave, y los contadores de intentos (historia 3).
 * Es una hoja: ningún módulo lo importa. Los hechos de Derivación y las respuestas llegan por
 * puertos que declara este módulo y que `aplicacion.ts` inyecta (ADR-015); Recepción y
 * Administración se usan solo por su `index` desde los adaptadores.
 */
import type { PgBoss } from 'pg-boss';
import type { Router } from 'express';
import type pg from 'pg';
import type { ConfigConsulta } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { ModuloAdministracion } from '../administracion/index.js';
import type { ModuloHistorial } from '../historial/index.js';
import type { ModuloRecepcion } from '../recepcion/index.js';
import { AutenticadorConsulta } from './application/autenticador-consulta.js';
import { ConsultarSeguimientoUseCase } from './application/consultar-seguimiento.use-case.js';
import { DescargarDocumentoRespuestaUseCase } from './application/descargar-documento-respuesta.use-case.js';
import { LimpiarContadoresUseCase } from './application/limpiar-contadores.use-case.js';
import type { RespuestasPublicas } from './domain/respuestas-publicas.port.js';
import type { SeguimientoDeDerivacion } from './domain/seguimiento-publico.port.js';
import { AdministracionAreasAdapter } from './infrastructure/administracion-areas.adapter.js';
import { Argon2VerificadorClave } from './infrastructure/argon2-verificador-clave.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { crearHuella } from './infrastructure/huella-hmac.js';
import { PgbossTareasConsulta } from './infrastructure/pgboss-tareas.js';
import { PostgresContadoresIntentos } from './infrastructure/postgres-contadores-intentos.js';
import { RecepcionExpedientesAdapter } from './infrastructure/recepcion-expedientes.adapter.js';
import { RecepcionLecturaAdapter } from './infrastructure/recepcion-lectura.adapter.js';
import { ConsultaController } from './presentation/consulta.controller.js';
import { crearRutasConsulta } from './presentation/consulta.routes.js';

export interface DependenciasConsulta {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'archivos'>;
  administracion: Pick<ModuloAdministracion, 'areas'>;
  /** INYECTADA: `crearSeguimientoPublico(pool)` de Derivación (ADR-015). */
  seguimiento: SeguimientoDeDerivacion;
  /** INYECTADA: `crearRespuestasPublicas(pool)` de Respuestas (ADR-015). */
  respuestas: RespuestasPublicas;
  /** Límites de intentos (FR-017; valores iniciales PENDIENTES, configurables). */
  limites: ConfigConsulta;
  /** Parámetros de Argon2id: los mismos que usó Recepción para guardar la clave. */
  argon2: { memoriaKib: number; iteraciones: number };
  /** `SECRETO_VERIFICACION`: clave del HMAC del origen y del código (no hay secretos nuevos). */
  secretoHmac: Buffer;
  tareas?: PgBoss;
  sondeoTareasSegundos?: number;
}

export interface ModuloConsulta {
  /** Rutas públicas, sin sesión: se montan ANTES de la autenticación. */
  rutasPublicas: Router;
  /** Programa la limpieza periódica de contadores (si no corre, solo crece la tabla). */
  registrarTareas(): Promise<void>;
  /** Para pruebas: ejecuta la limpieza ahora. */
  limpiarContadores(): Promise<number>;
}

export async function crearModuloConsulta(deps: DependenciasConsulta): Promise<ModuloConsulta> {
  const contadores = new PostgresContadoresIntentos(deps.pool);
  // El hash simulado se calcula una sola vez, al arrancar (research D4).
  const verificador = await Argon2VerificadorClave.crear(deps.argon2);
  const historial = new HistorialAdapter(deps.historial, deps.uow);
  const autenticador = new AutenticadorConsulta({
    contadores,
    expedientes: new RecepcionExpedientesAdapter(deps.recepcion.expedientes),
    verificador,
    historial,
    huella: crearHuella(deps.secretoHmac),
    limites: { codigo: deps.limites.codigo, origen: deps.limites.origen },
  });
  const controlador = new ConsultaController({
    consultar: new ConsultarSeguimientoUseCase({
      autenticador,
      seguimiento: deps.seguimiento,
      respuestas: deps.respuestas,
      nombres: new AdministracionAreasAdapter(deps.administracion.areas),
      historial,
    }),
    descargar: new DescargarDocumentoRespuestaUseCase({
      autenticador,
      respuestas: deps.respuestas,
      lectura: new RecepcionLecturaAdapter(deps.recepcion.archivos),
      historial,
    }),
  });
  const limpiar = new LimpiarContadoresUseCase(contadores);

  return {
    rutasPublicas: crearRutasConsulta(controlador),
    limpiarContadores: () => limpiar.ejecutar(),
    async registrarTareas() {
      if (!deps.tareas) return;
      await new PgbossTareasConsulta(deps.tareas, {
        ...(deps.sondeoTareasSegundos === undefined
          ? {}
          : { sondeoSegundos: deps.sondeoTareasSegundos }),
      }).registrarLimpieza(deps.limites.limpiezaCron, () => limpiar.ejecutar());
    },
  };
}
