/**
 * SubirDocumentoDerivacionUseCase (T070; FR-005, research D9): deja el documento en el área temporal
 * con las mismas reglas de validación que los adjuntos de la 002. Se usa al derivar.
 */
import type { ArchivoSubido, ArchivosDerivacion } from '../domain/archivos.port.js';

export class SubirDocumentoDerivacionUseCase {
  constructor(private readonly deps: { archivos: Pick<ArchivosDerivacion, 'subirTemporal'> }) {}

  ejecutar(archivo: ArchivoSubido, usuarioId: string) {
    return this.deps.archivos.subirTemporal(archivo, usuarioId);
  }
}
