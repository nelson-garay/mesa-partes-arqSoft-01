/** Puerto RespuestasPublicas del consumidor (T055): sin responsable, rol ni envío (FR-014). */
export interface DocumentoPublico {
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
  documentos: DocumentoPublico[];
}

export interface DocumentoDeRespuestaPublico {
  ruta: string;
  sha256: Buffer;
  nombre: string;
  tipoMime: string;
}

export interface RespuestasPublicas {
  deExpediente(expedienteId: string): Promise<RespuestaParaAdministrado[]>;
  /** Una sola condición `id` y `expediente_id`: un documento ajeno o inexistente es `null`. */
  documentoDeExpediente(
    expedienteId: string,
    documentoId: string,
  ): Promise<DocumentoDeRespuestaPublico | null>;
}
