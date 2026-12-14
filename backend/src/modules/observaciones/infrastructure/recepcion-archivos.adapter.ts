/** Adaptador de Recepción para los archivos de la subsanación (ADR-026, ADR-012). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ArchivoSubido,
  ArchivosSubsanacion,
  DocumentoConfirmado,
} from '../domain/archivos-subsanacion.port.js';

export class RecepcionArchivosAdapter implements ArchivosSubsanacion {
  constructor(
    private readonly archivos: Pick<
      ModuloRecepcion['archivos'],
      | 'subirTemporalDeEnvio'
      | 'confirmarDeEnvio'
      | 'descartarTemporalDeEnvio'
      | 'descartar'
      | 'leerVerificado'
    >,
  ) {}

  async subirTemporal(archivo: ArchivoSubido, dueno: Buffer): Promise<{ id: string }> {
    const adjunto = await this.archivos.subirTemporalDeEnvio(archivo, dueno);
    return { id: adjunto.id };
  }

  confirmar(temporalId: string, dueno: Buffer): Promise<DocumentoConfirmado> {
    return this.archivos.confirmarDeEnvio(temporalId, dueno);
  }

  descartar(ruta: string): Promise<void> {
    return this.archivos.descartar(ruta);
  }

  descartarTemporal(temporalId: string): Promise<void> {
    return this.archivos.descartarTemporalDeEnvio(temporalId);
  }

  leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer> {
    return this.archivos.leerVerificado(ruta, sha256);
  }
}
