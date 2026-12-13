/**
 * Puerto del consumidor (ADR-026): los archivos de la subsanación usan el almacén de Recepción, con
 * un dueño efímero (32 bytes aleatorios de la petición que no salen del servidor).
 */
export interface ArchivoSubido {
  id: string;
  nombreOriginal: string;
}

export interface DocumentoConfirmado {
  ruta: string;
  sha256: Buffer;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
}

export interface ArchivosSubsanacion {
  /** Valida el contenido; si no pasa, lanza `ArchivoRechazadoError` y borra el archivo. */
  subirTemporal(archivo: ArchivoSubido, dueno: Buffer): Promise<{ id: string }>;
  /** Dentro de una transacción: enlaza el temporal del dueño al área de documentos. */
  confirmar(temporalId: string, dueno: Buffer): Promise<DocumentoConfirmado>;
  /** Quita el enlace si la transacción que lo confirmó se revirtió. */
  descartar(ruta: string): Promise<void>;
  /** Quita un temporal (archivo y fila); tolera lo que ya no esté. */
  descartarTemporal(temporalId: string): Promise<void>;
  /** El contenido si su huella coincide; si no, `DocumentoAlteradoError` (Principio II). */
  leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer>;
}
