/**
 * Puerto del consumidor (T021; research D8, ADR-012): los documentos de respuesta usan el almacén
 * de Recepción, igual que los de derivación.
 */
export interface ArchivoSubido {
  id: string;
  nombreOriginal: string;
}

export interface AdjuntoSubido {
  id: string;
  clase: string;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
  sha256: Buffer;
  expiraEn: Date;
}

export interface DocumentoConfirmado {
  ruta: string;
  sha256: Buffer;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
}

export interface ArchivosRespuesta {
  subirTemporal(archivo: ArchivoSubido, usuarioId: string): Promise<AdjuntoSubido>;
  /** Dentro de una transacción: enlaza el temporal propio al área de documentos. */
  confirmar(temporalId: string, usuarioId: string): Promise<DocumentoConfirmado>;
  /** Quita el enlace si la transacción que lo confirmó se revirtió. */
  descartar(ruta: string): Promise<void>;
  /** El contenido si su huella coincide; si no, DocumentoAlteradoError (Principio II). */
  leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer>;
}
