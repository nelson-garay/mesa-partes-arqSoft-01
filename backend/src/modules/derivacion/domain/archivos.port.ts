/**
 * El documento de derivación usa el almacén de Recepción (T065; research D9, ADR-012). El archivo
 * subido llega tal como lo dejó el middleware de subida.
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

export interface ArchivosDerivacion {
  subirTemporal(archivo: ArchivoSubido, usuarioId: string): Promise<AdjuntoSubido>;
  /** Dentro de una transacción: enlaza el temporal propio al área de documentos. */
  confirmar(temporalId: string, usuarioId: string): Promise<DocumentoConfirmado>;
  /** Quita el enlace si la transacción que lo confirmó se revirtió. */
  descartar(ruta: string): Promise<void>;
  /** El contenido si su huella coincide; si no, DocumentoAlteradoError (Principio II). */
  leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer>;
}
