/**
 * DescargarDocumentoSubsanacionUseCase (FR-029, FR-033; ADR-030 punto 4): entrega al personal una
 * versión de un documento de subsanación. Orden: comprueba el acceso por derivación vigente → lee el
 * archivo verificando su huella (si no coincide: `DOCUMENTO_ALTERADO`) → registra
 * `DOCUMENTO_SUBSANACION_DESCARGADO` → entrega. Si el historial no responde: 503
 * `AUDITORIA_NO_DISPONIBLE` y ningún archivo. Nunca se registra el contenido del archivo.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  AuditoriaNoDisponibleError,
  DocumentoAlteradoError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { AccesoDeArea } from '../domain/acceso-de-area.port.js';
import type { ArchivosSubsanacion } from '../domain/archivos-subsanacion.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { RepositorioObservaciones } from '../domain/observacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface ArchivoDeSubsanacion {
  contenido: Buffer;
  nombre: string;
  tipoMime: string;
  sha256: Buffer;
}

export class DescargarDocumentoSubsanacionUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioObservaciones, 'documento'>;
      acceso: AccesoDeArea;
      expedientes: Pick<ConsultaExpedientes, 'obtener'>;
      archivos: Pick<ArchivosSubsanacion, 'leerVerificado'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(e: {
    expedienteId: string;
    subsanacionId: string;
    documentoId: string;
    usuario: { areaId: string };
  }): Promise<ArchivoDeSubsanacion> {
    const { repositorio, acceso, expedientes, archivos, historial, uow } = this.deps;
    const expediente = await expedientes.obtener(e.expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const entidad = { tipo: 'EXPEDIENTE' as const, id: expediente.id, etiqueta: expediente.codigo };
    const permiso = await acceso.accesoDeArea(e.expedienteId, e.usuario.areaId);
    if (!permiso.documentos) {
      const error = new AccesoDenegadoError(
        'Su área no tiene este expediente en trámite.',
        'SIN_DERIVACION_VIGENTE',
      );
      await uow.ejecutar(() =>
        historial.registrar({
          accion: 'ACCESO_DENEGADO',
          entidad,
          detalle: { motivo: error.codigo },
        }),
      );
      throw error;
    }
    const documento = await repositorio.documento(e.expedienteId, e.subsanacionId, e.documentoId);
    if (!documento) {
      throw new NoEncontradoError('No se encontró el documento.', 'DOCUMENTO_NO_ENCONTRADO');
    }
    let contenido: Buffer;
    try {
      contenido = await archivos.leerVerificado(documento.ruta, documento.sha256);
    } catch (error) {
      if (error instanceof DocumentoAlteradoError) {
        await uow
          .ejecutar(() =>
            historial.registrar({
              accion: 'DOCUMENTO_ALTERADO',
              entidad,
              detalle: { origen: 'SUBSANACION', documentoId: documento.id },
            }),
          )
          .catch(() => undefined);
      }
      throw error;
    }
    // El evento va ANTES de entregar: sin él no se entrega nada (ADR-030, punto 4).
    try {
      await uow.ejecutar(() =>
        historial.registrar({
          accion: 'DOCUMENTO_SUBSANACION_DESCARGADO',
          entidad,
          detalle: {
            subsanacionId: e.subsanacionId,
            documentoId: documento.id,
            huella: documento.sha256.toString('hex'),
          },
        }),
      );
    } catch (error) {
      throw new AuditoriaNoDisponibleError({ cause: error });
    }
    return {
      contenido,
      nombre: documento.nombreOriginal,
      tipoMime: documento.tipoMime,
      sha256: documento.sha256,
    };
  }
}
