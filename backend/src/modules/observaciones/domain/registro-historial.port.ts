/** Eventos de Observaciones, siempre sobre el expediente (ADR-030; FR-031). */
export type AccionObservacion =
  | 'OBSERVACION_REGISTRADA'
  | 'SUBSANACION_RECIBIDA'
  | 'DOCUMENTO_SUBSANACION_INCORPORADO'
  | 'DOCUMENTO_SUBSANACION_REEMPLAZADO'
  | 'DOCUMENTO_SUBSANACION_DESCARGADO'
  | 'DOCUMENTO_ALTERADO'
  | 'ACCESO_DENEGADO';

export interface EventoObservacion {
  accion: AccionObservacion;
  entidad: { tipo: 'EXPEDIENTE'; id: string; etiqueta: string };
  detalle: Record<string, unknown>;
}

/** Actor explícito: el administrado identificado por el expediente (ADR-030, FR-032). */
export interface ActorAdministrado {
  tipo: 'ADMINISTRADO';
  /** «<tipo de documento> <número>», nunca la clave. */
  nombreUsuario: string;
}

export interface RegistroHistorial {
  /** Sin `actor`, el usuario en sesión. */
  registrar(evento: EventoObservacion, actor?: ActorAdministrado): Promise<void>;
}
