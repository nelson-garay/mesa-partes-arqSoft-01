/** Adaptador de Recepción para el documento de respuesta (T027; research D8, ADR-012). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ArchivoSubido,
  ArchivosRespuesta,
  DocumentoConfirmado,
} from '../domain/archivos-respuesta.port.js';

export class RecepcionArchivosAdapter implements ArchivosRespuesta {
  constructor(private readonly archivos: ModuloRecepcion['archivos']) {}

  subirTemporal(archivo: ArchivoSubido, usuarioId: string) {
    return this.archivos.subirTemporal(archivo, usuarioId);
  }

  confirmar(temporalId: string, usuarioId: string): Promise<DocumentoConfirmado> {
    return this.archivos.confirmar(temporalId, usuarioId);
  }

  descartar(ruta: string): Promise<void> {
    return this.archivos.descartar(ruta);
  }

  leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer> {
    return this.archivos.leerVerificado(ruta, sha256);
  }
}
