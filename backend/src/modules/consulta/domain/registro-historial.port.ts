/**
 * Puerto RegistroHistorial del consumidor (T055; research D7). El actor del administrado es
 * siempre `ANONIMO` «administrado (sin cuenta»): lo fija el adaptador, no el caso de uso. Nunca se
 * envía la clave, el texto de una respuesta ni una dirección IP (solo el HMAC del origen).
 */
export type AccionConsulta =
  | 'SEGUIMIENTO_CONSULTADO'
  | 'DOCUMENTO_RESPUESTA_DESCARGADO'
  | 'SEGUIMIENTO_DENEGADO'
  | 'SEGUIMIENTO_BLOQUEADO'
  | 'DOCUMENTO_ALTERADO';

export interface EventoConsulta {
  accion: AccionConsulta;
  /** `id` ausente cuando el código no existe. */
  entidad: { tipo: 'EXPEDIENTE'; id?: string; etiqueta?: string };
  detalle: Record<string, unknown>;
}

export interface RegistroHistorial {
  registrar(evento: EventoConsulta): Promise<void>;
}
