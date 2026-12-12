/**
 * SubirDocumentoRespuestaUseCase (T023; FR-003, research D8): deja el documento en el área
 * temporal con las mismas reglas de validación que los adjuntos de la 002. Se usa al responder.
 */
import type { ArchivoSubido, ArchivosRespuesta } from '../domain/archivos-respuesta.port.js';

export class SubirDocumentoRespuestaUseCase {
  constructor(private readonly deps: { archivos: Pick<ArchivosRespuesta, 'subirTemporal'> }) {}

  ejecutar(archivo: ArchivoSubido, usuarioId: string) {
    return this.deps.archivos.subirTemporal(archivo, usuarioId);
  }
}
