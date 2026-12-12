/** Puerto LecturaVerificada del consumidor (T055; ADR-012): falla si la huella no coincide. */
export interface LecturaVerificada {
  leer(ruta: string, sha256: Buffer): Promise<Buffer>;
}

/** Lo que lanza el adaptador cuando el documento falta o su huella no coincide. */
export class DocumentoNoVerificableError extends Error {
  constructor(readonly faltante: boolean) {
    super(
      faltante
        ? 'El documento falta en el almacenamiento'
        : 'El documento no coincide con su huella',
    );
  }
}
