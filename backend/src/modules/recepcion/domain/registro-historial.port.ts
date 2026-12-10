/**
 * Puerto RegistroHistorial de Recepción (T048). Las actuaciones PÚBLICAS siempre llevan un actor
 * explícito (ADMINISTRADO o ANONIMO): nunca el de la sesión (research D12).
 */
export interface ActorRecepcion {
  tipo: 'USUARIO' | 'SISTEMA' | 'ANONIMO' | 'ADMINISTRADO';
  id?: string;
  nombreUsuario?: string;
  rol?: string;
  areaId?: string;
  areaNombre?: string;
}

export type AccionRecepcion =
  | 'VERIFICACION_CORREO_SOLICITADA'
  | 'EXPEDIENTE_REGISTRADO'
  | 'DOCUMENTO_INCORPORADO'
  | 'EXPEDIENTE_CONSULTADO'
  | 'DOCUMENTO_DESCARGADO'
  | 'INGRESO_REVISADO'
  | 'CARGO_REIMPRESO'
  | 'DOCUMENTO_ALTERADO'
  | 'DOCUMENTOS_VERIFICADOS'
  | 'ACCESO_DENEGADO';

export interface EventoRecepcion {
  /** Obligatorio en las actuaciones públicas; en las del personal, el de la sesión si falta. */
  actor?: ActorRecepcion;
  accion: AccionRecepcion;
  entidad: { tipo: 'EXPEDIENTE' | 'VERIFICACION_CORREO'; id?: string; etiqueta?: string };
  detalle: Record<string, unknown>;
}

export interface RegistroHistorial {
  registrar(evento: EventoRecepcion): Promise<void>;
}
