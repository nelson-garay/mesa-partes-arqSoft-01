/**
 * Raíz de composición del módulo Observaciones (004; contracts/api-publica-modulos.md §2): el área
 * observa un expediente y el administrado se entera por correo. La compuerta y el acceso llegan
 * INYECTADOS por `aplicacion.ts` (ADR-015): este módulo no importa a Derivación. La subsanación
 * pública llega a `consulta` por el puerto `Subsanaciones` (`subsanaciones`), que Consulta declara y
 * este módulo cumple por estructura (ADR-025).
 */
import { Router } from 'express';
import type pg from 'pg';
import type { ConfigObservaciones } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import type { ModuloHistorial } from '../historial/index.js';
import type { ModuloNotificaciones } from '../notificaciones/index.js';
import type { ModuloRecepcion } from '../recepcion/index.js';
import { ListarObservacionesUseCase } from './application/listar-observaciones.js';
import { DescargarDocumentoSubsanacionUseCase } from './application/descargar-documento-subsanacion.js';
import { SubsanarExpedienteUseCase } from './application/subsanar-expediente.js';
import { PrepararObservacionUseCase } from './application/preparar-observacion.js';
import { RegistrarObservacionUseCase } from './application/registrar-observacion.js';
import type { AccesoDeArea } from './domain/acceso-de-area.port.js';
import type { CompuertaExpediente } from './domain/compuerta-expediente.port.js';
import { PoliticaObservacion } from './domain/politica-observacion.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { NotificacionesAdapter } from './infrastructure/notificaciones.adapter.js';
import { RecepcionArchivosAdapter } from './infrastructure/recepcion-archivos.adapter.js';
import { PostgresObservacionRepository } from './infrastructure/postgres-observacion.repository.js';
import { RecepcionExpedientesAdapter } from './infrastructure/recepcion-expedientes.adapter.js';
import { ObservacionesController } from './presentation/observaciones.controller.js';
import { crearRutasObservaciones } from './presentation/observaciones.routes.js';

const INSTITUCION = 'IES Público Manuel Antonio Hierro Pozo';

export interface DependenciasObservaciones {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'archivos'>;
  notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe'>;
  /** INYECTADA: `crearCompuertaExpediente(pool)` de Derivación. */
  compuerta: CompuertaExpediente;
  /** INYECTADA: `crearConsultaAcceso(pool)` de Derivación; la cumple por estructura. */
  acceso: AccesoDeArea;
  politica: ConfigObservaciones;
  /** Sin él no hay rutas. */
  requerirRol?: RequerirRol;
  reloj?: Reloj;
}

export interface ModuloObservaciones {
  /** Rutas del personal (con sesión): después de la autenticación. */
  rutas: Router;
  /** Cumple por estructura el puerto `Subsanaciones` que declara Consulta (ADR-025). */
  subsanaciones: { presentar: SubsanarExpedienteUseCase['presentar'] };
}

export function crearModuloObservaciones(deps: DependenciasObservaciones): ModuloObservaciones {
  const reloj = deps.reloj ?? relojDelSistema;
  const repositorio = new PostgresObservacionRepository(deps.pool);
  const expedientes = new RecepcionExpedientesAdapter(deps.recepcion.expedientes);
  const notificador = new NotificacionesAdapter({
    notificaciones: deps.notificaciones,
    expedientes: deps.recepcion.expedientes,
    avisoUrl: deps.politica.avisoUrl,
    institucion: INSTITUCION,
  });
  const historial = new HistorialAdapter(deps.historial);
  const politica = new PoliticaObservacion();
  const archivos = new RecepcionArchivosAdapter(deps.recepcion.archivos);
  const subsanar = new SubsanarExpedienteUseCase({
    compuerta: deps.compuerta,
    expedientes,
    repositorio,
    archivos,
    historial,
    uow: deps.uow,
    reloj,
    maxArchivos: deps.politica.maxArchivos,
  });

  const controlador = new ObservacionesController({
    preparar: new PrepararObservacionUseCase({
      compuerta: deps.compuerta,
      expedientes,
      repositorio,
      politica,
    }),
    registrar: new RegistrarObservacionUseCase({
      compuerta: deps.compuerta,
      expedientes,
      repositorio,
      notificador,
      historial,
      politica,
      uow: deps.uow,
      reloj,
    }),
    listar: new ListarObservacionesUseCase({
      repositorio,
      acceso: deps.acceso,
      expedientes,
      notificador,
      historial,
      uow: deps.uow,
    }),
    descargar: new DescargarDocumentoSubsanacionUseCase({
      repositorio,
      acceso: deps.acceso,
      expedientes,
      archivos,
      historial,
      uow: deps.uow,
    }),
  });

  return {
    subsanaciones: { presentar: (e) => subsanar.presentar(e) },
    rutas: deps.requerirRol
      ? crearRutasObservaciones({ controlador, requerirRol: deps.requerirRol })
      : Router(),
  };
}
