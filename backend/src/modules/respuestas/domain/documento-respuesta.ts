/**
 * Documento de una respuesta (T020; FR-003, ADR-012; data-model.md › documento_respuesta.*).
 * Escritura única: ni la ruta ni la huella cambian después de confirmarse.
 */
export interface DocumentoRespuesta {
  /** Es el último segmento de `ruta` (data-model.md › documento_respuesta.ruta). */
  id: string;
  respuestaId: string;
  expedienteId: string;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
  sha256: Buffer;
  /** Relativa al volumen de ADR-012: documentos/AAAA/MM/<id>. */
  ruta: string;
  incorporadoEn: Date;
}

/** El id del documento es el último segmento de la ruta que dejó Recepción. */
export function idDeDocumento(ruta: string): string {
  return ruta.slice(ruta.lastIndexOf('/') + 1);
}
