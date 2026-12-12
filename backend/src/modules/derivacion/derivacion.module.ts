/**
 * Raíz de composición del módulo Derivación (T075, T102; contracts/api-publica-modulos.md): la
 * derivación del ingreso (historia 1), la bandeja del área con la recepción (historia 2) y derivar
 * desde un área con lo enviado y el recorrido (historia 3) y devolver (historia 4).
 */
import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import type { ConfigDerivacion } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import type { ConsultaAreas, ConsultaUsuarios } from '../administracion/index.js';
import type { ModuloHistorial } from '../historial/index.js';
import type { ModuloRecepcion } from '../recepcion/index.js';
import { ConfirmarRecepcionUseCase } from './application/confirmar-recepcion.use-case.js';
import { ConsultarBandejaUseCase } from './application/consultar-bandeja.use-case.js';
import { ConsultarDerivacionUseCase } from './application/consultar-derivacion.use-case.js';
import { ConsultarEnviadosUseCase } from './application/consultar-enviados.use-case.js';
import { ConsultarExpedienteAreaUseCase } from './application/consultar-expediente-area.use-case.js';
import { ConsultarRecorridoUseCase } from './application/consultar-recorrido.use-case.js';
import { ArchivarExpedienteUseCase } from './application/archivar-expediente.use-case.js';
import { ConsultarArchivadosUseCase } from './application/consultar-archivados.use-case.js';
import { PrepararArchivoUseCase } from './application/preparar-archivo.use-case.js';
import { DevolverDerivacionUseCase } from './application/devolver-derivacion.use-case.js';
import { DescargarDocumentoAreaUseCase } from './application/descargar-documento-area.use-case.js';
import { DescargarDocumentoDerivacionUseCase } from './application/descargar-documento-derivacion.use-case.js';
import { DerivarExpedienteUseCase } from './application/derivar-expediente.use-case.js';
import { PrepararDerivacionUseCase } from './application/preparar-derivacion.use-case.js';
import { SubirDocumentoDerivacionUseCase } from './application/subir-documento-derivacion.use-case.js';
import { PoliticaArchivo } from './domain/politica-archivo.js';
import { PoliticaDerivacion } from './domain/politica-derivacion.js';
import type { RespuestasDelArea } from './domain/respuestas-del-area.port.js';
import {
  AdministracionAreasAdapter,
  AdministracionPersonalAdapter,
} from './infrastructure/administracion-areas.adapter.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { PostgresDerivacionRepository } from './infrastructure/postgres-derivacion.repository.js';
import { RecepcionArchivosAdapter } from './infrastructure/recepcion-archivos.adapter.js';
import { RecepcionExpedientesAdapter } from './infrastructure/recepcion-expedientes.adapter.js';
import { DerivacionController } from './presentation/derivacion.controller.js';
import { crearRutasDerivacion } from './presentation/derivacion.routes.js';

export interface DependenciasDerivacion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  recepcion: Pick<ModuloRecepcion, 'expedientes' | 'documentos' | 'archivos'>;
  areas: Pick<ConsultaAreas, 'obtener' | 'listarActivas' | 'bloquearActivas'>;
  usuarios: Pick<ConsultaUsuarios, 'nombresDeUsuario' | 'activosPorArea'>;
  politica: ConfigDerivacion;
  /** 005 (FR-020): `ARCHIVO_EXIGE_RESPUESTA`. */
  archivo: { exigeRespuesta: boolean };
  /** Puerto del consumidor (ADR-015): solo se consulta con `archivo.exigeRespuesta`. */
  respuestas: RespuestasDelArea;
  /** Sin él no hay rutas. */
  requerirRol?: RequerirRol;
  /** multer de Recepción, para POST /derivacion/adjuntos. */
  subida: RequestHandler;
  reloj?: Reloj;
}

export function crearModuloDerivacion(deps: DependenciasDerivacion) {
  const reloj = deps.reloj ?? relojDelSistema;
  const repositorio = new PostgresDerivacionRepository(deps.pool);
  const expedientes = new RecepcionExpedientesAdapter(
    deps.recepcion.expedientes,
    deps.recepcion.documentos,
  );
  const archivos = new RecepcionArchivosAdapter(deps.recepcion.archivos);
  const areas = new AdministracionAreasAdapter(deps.areas);
  const personal = new AdministracionPersonalAdapter(deps.usuarios);
  const politica = new PoliticaDerivacion({
    conocimientoDeriva: deps.politica.conocimientoDeriva,
    atencionSimultanea: deps.politica.atencionSimultanea,
  });
  const politicaArchivo = new PoliticaArchivo({ exigeRespuesta: deps.archivo.exigeRespuesta });
  const historial = new HistorialAdapter(deps.historial);
  const comunes = { repositorio, expedientes, areas, personal, historial, uow: deps.uow };

  const controlador = new DerivacionController({
    preparar: new PrepararDerivacionUseCase({
      repositorio,
      expedientes,
      areas,
      personal,
      politica,
    }),
    derivar: new DerivarExpedienteUseCase({
      ...comunes,
      archivos,
      politica,
      configuracion: deps.politica,
      reloj,
    }),
    subirDocumento: new SubirDocumentoDerivacionUseCase({ archivos }),
    bandeja: new ConsultarBandejaUseCase({
      ...comunes,
      configuracion: { conocimientoConfirma: deps.politica.conocimientoConfirma },
    }),
    confirmarRecepcion: new ConfirmarRecepcionUseCase({ ...comunes, reloj }),
    devolver: new DevolverDerivacionUseCase({ ...comunes, reloj }),
    consultarDerivacion: new ConsultarDerivacionUseCase(comunes),
    consultarExpediente: new ConsultarExpedienteAreaUseCase(comunes),
    enviados: new ConsultarEnviadosUseCase(comunes),
    recorrido: new ConsultarRecorridoUseCase(comunes),
    descargarDocumento: new DescargarDocumentoAreaUseCase(comunes),
    descargarDocumentoDerivacion: new DescargarDocumentoDerivacionUseCase({ ...comunes, archivos }),
    prepararArchivo: new PrepararArchivoUseCase({
      repositorio,
      expedientes,
      respuestas: deps.respuestas,
      politica: politicaArchivo,
    }),
    archivar: new ArchivarExpedienteUseCase({
      ...comunes,
      respuestas: deps.respuestas,
      politica: politicaArchivo,
      reloj,
    }),
    archivados: new ConsultarArchivadosUseCase(comunes),
  });

  return {
    /** Rutas /derivacion/*: después de la autenticación. */
    rutas: deps.requerirRol
      ? crearRutasDerivacion({ controlador, requerirRol: deps.requerirRol, subida: deps.subida })
      : Router(),
  };
}

export type ModuloDerivacion = ReturnType<typeof crearModuloDerivacion>;
