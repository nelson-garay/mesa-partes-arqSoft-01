/** Eventos de Respuestas, siempre sobre el expediente y sin datos personales (T021; research D7). */
export type AccionRespuesta =
  | 'RESPUESTA_REGISTRADA'
  | 'DOCUMENTO_RESPUESTA_INCORPORADO'
  | 'DOCUMENTO_DESCARGADO'
  | 'DOCUMENTO_ALTERADO'
  | 'ACCESO_DENEGADO';

export interface EventoRespuesta {
  accion: AccionRespuesta;
  entidad: { tipo: 'EXPEDIENTE'; id: string; etiqueta: string };
  detalle: Record<string, unknown>;
}

export interface RegistroHistorial {
  registrar(evento: EventoRespuesta): Promise<void>;
}
