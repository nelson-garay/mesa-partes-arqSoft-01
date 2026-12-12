/**
 * Raíz de composición del módulo Respuestas (T011, T031, T032; contracts/api-publica-modulos.md):
 * la respuesta del área al administrado (historia 1) y, en la fase 5, la conformidad del voucher
 * (historia 2). La compuerta y el acceso llegan INYECTADOS por `aplicacion.ts` (ADR-015): este
 * módulo no importa a Derivación.
 */
import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import type { ConfigRespuestas } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import type { ConsultaUsuarios } from '../administracion/index.js';
import type { ModuloHistorial } from '../historial/index.js';
import type { ModuloNotificaciones } from '../notificaciones/index.js';
import type { ModuloRecepcion } from '../recepcion/index.js';
import { DescargarDocumentoRespuestaUseCase } from './application/descargar-documento-respuesta.use-case.js';
import { ListarRespuestasUseCase } from './application/listar-respuestas.use-case.js';
import { PrepararRespuestaUseCase } from './application/preparar-respuesta.use-case.js';
import { RegistrarRespuestaUseCase } from './application/registrar-respuesta.use-case.js';
import { SubirDocumentoRespuestaUseCase } from './application/subir-documento-respuesta.use-case.js';
import type { AccesoDeArea } from './domain/acceso-de-area.port.js';
import type { CompuertaExpediente } from './domain/compuerta-expediente.port.js';
import { PoliticaRespuesta } from './domain/politica-respuesta.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { NotificacionesAdapter } from './infrastructure/notificaciones.adapter.js';
import { PostgresRespuestaRepository } from './infrastructure/postgres-respuesta.repository.js';
import { RecepcionArchivosAdapter } from './infrastructure/recepcion-archivos.adapter.js';
import { RecepcionExpedientesAdapter } from './infrastructure/recepcion-expedientes.adapter.js';
import { RespuestasController } from './presentation/respuestas.controller.js';
import { crearRutasRespuestas } from './presentation/respuestas.routes.js';

const INSTITUCION = 'IES Público Manuel Antonio Hierro Pozo';

export interface DependenciasRespuestas {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'archivos'>;
  notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe'>;
  usuarios: Pick<ConsultaUsuarios, 'nombresDeUsuario'>;
  /** INYECTADA: `crearCompuertaExpediente(pool)` de Derivación. */
  compuerta: CompuertaExpediente;
  /** INYECTADA: `crearConsultaAcceso(pool)` de Derivación; la cumple por estructura. */
  acceso: AccesoDeArea;
  politica: ConfigRespuestas;
  /** Sin él no hay rutas. */
  requerirRol?: RequerirRol;
  /** multer de Recepción, para POST /respuestas/adjuntos. */
  subida: RequestHandler;
  reloj?: Reloj;
}

export interface ModuloRespuestas {
  /** Rutas del personal (con sesión): después de la autenticación. */
  rutas: Router;
}

export function crearModuloRespuestas(deps: DependenciasRespuestas): ModuloRespuestas {
  const reloj = deps.reloj ?? relojDelSistema;
  const repositorio = new PostgresRespuestaRepository(deps.pool);
  const expedientes = new RecepcionExpedientesAdapter(deps.recepcion.expedientes);
  const archivos = new RecepcionArchivosAdapter(deps.recepcion.archivos);
  const notificador = new NotificacionesAdapter({
    notificaciones: deps.notificaciones,
    expedientes: deps.recepcion.expedientes,
    avisoUrl: deps.politica.avisoUrl,
    institucion: INSTITUCION,
  });
  const historial = new HistorialAdapter(deps.historial);
  const politica = new PoliticaRespuesta();

  const controlador = new RespuestasController({
    preparar: new PrepararRespuestaUseCase({ compuerta: deps.compuerta, expedientes, politica }),
    subirDocumento: new SubirDocumentoRespuestaUseCase({ archivos }),
    registrar: new RegistrarRespuestaUseCase({
      compuerta: deps.compuerta,
      expedientes,
      repositorio,
      archivos,
      notificador,
      historial,
      politica,
      uow: deps.uow,
      reloj,
    }),
    listar: new ListarRespuestasUseCase({
      repositorio,
      acceso: deps.acceso,
      expedientes,
      notificador,
      nombresDeUsuario: (ids) => deps.usuarios.nombresDeUsuario(ids),
      historial,
      uow: deps.uow,
    }),
    descargarDocumento: new DescargarDocumentoRespuestaUseCase({
      repositorio,
      acceso: deps.acceso,
      expedientes,
      archivos,
      historial,
      uow: deps.uow,
    }),
  });

  return {
    rutas: deps.requerirRol
      ? crearRutasRespuestas({
          controlador,
          requerirRol: deps.requerirRol,
          subida: deps.subida,
        })
      : Router(),
  };
}
