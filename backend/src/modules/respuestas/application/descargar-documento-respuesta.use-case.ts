/**
 * DescargarDocumentoRespuestaUseCase (T024; contracts/openapi.yaml): el personal con acceso a los
 * documentos del expediente (ADR-015) descarga un documento de respuesta. La huella se comprueba
 * antes de entregarlo (ADR-012); si no coincide se registra DOCUMENTO_ALTERADO y se propaga el
 * error. Registra DOCUMENTO_DESCARGADO.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  DocumentoAlteradoError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { AccesoDeArea } from '../domain/acceso-de-area.port.js';
import type { ArchivosRespuesta } from '../domain/archivos-respuesta.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioRespuestas } from '../domain/respuesta.repository.js';

export interface ArchivoDeRespuesta {
  contenido: Buffer;
  nombre: string;
  tipoMime: string;
  sha256: Buffer;
}

export class DescargarDocumentoRespuestaUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioRespuestas, 'documento'>;
      acceso: AccesoDeArea;
      expedientes: ConsultaExpedientes;
      archivos: Pick<ArchivosRespuesta, 'leerVerificado'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(e: {
    expedienteId: string;
    respuestaId: string;
    documentoId: string;
    usuario: { areaId: string };
  }): Promise<ArchivoDeRespuesta> {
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
    const documento = await repositorio.documento(e.expedienteId, e.respuestaId, e.documentoId);
    if (!documento) {
      throw new NoEncontradoError('No se encontró el documento.', 'DOCUMENTO_NO_ENCONTRADO');
    }
    try {
      const contenido = await archivos.leerVerificado(documento.ruta, documento.sha256);
      await uow.ejecutar(() =>
        historial.registrar({
          accion: 'DOCUMENTO_DESCARGADO',
          entidad,
          detalle: { origen: 'RESPUESTA', respuestaId: e.respuestaId, documentoId: documento.id },
        }),
      );
      return {
        contenido,
        nombre: documento.nombreOriginal,
        tipoMime: documento.tipoMime,
        sha256: documento.sha256,
      };
    } catch (error) {
      if (error instanceof DocumentoAlteradoError) {
        await uow.ejecutar(() =>
          historial.registrar({
            accion: 'DOCUMENTO_ALTERADO',
            entidad,
            detalle: { origen: 'RESPUESTA', respuestaId: e.respuestaId, documentoId: documento.id },
          }),
        );
      }
      throw error;
    }
  }
}
