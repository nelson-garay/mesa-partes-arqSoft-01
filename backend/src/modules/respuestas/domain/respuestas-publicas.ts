/**
 * Lectura pública de las respuestas (T063; research D6, FR-014): solo lo que ve el administrado.
 * Sin responsable, rol, `corrige_id` interno ni `envio_id`. Respuestas no sabe quién la consume.
 */
export interface DocumentoPublicoDeRespuesta {
  id: string;
  nombre: string;
  tipoMime: string;
  tamanoBytes: number;
}

export interface RespuestaParaAdministrado {
  id: string;
  areaId: string;
  areaNombre: string;
  registradaEn: Date;
  texto: string;
  documentos: DocumentoPublicoDeRespuesta[];
}

export interface RespuestasPublicas {
  deExpediente(expedienteId: string): Promise<RespuestaParaAdministrado[]>;
  /** Una sola condición `id` y `expediente_id`: un documento ajeno o inexistente es `null` (D4). */
  documentoDeExpediente(
    expedienteId: string,
    documentoId: string,
  ): Promise<{ ruta: string; sha256: Buffer; nombre: string; tipoMime: string } | null>;
}
