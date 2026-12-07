/**
 * Puerto RegistroHistorial de Notificaciones. El dominio no importa otros módulos: el actor se
 * describe aquí y el adaptador lo traduce al Historial (research D11).
 */
export interface ActorExplicito {
  tipo: 'USUARIO' | 'SISTEMA' | 'ANONIMO' | 'ADMINISTRADO';
  id?: string;
  nombreUsuario?: string;
  rol?: string;
  areaId?: string;
  areaNombre?: string;
}

export interface EventoNotificacion {
  /** Sin actor: el usuario en sesión, o SISTEMA si no hay (p. ej., en el worker). */
  actor?: ActorExplicito;
  accion:
    | 'NOTIFICACION_PROGRAMADA'
    | 'NOTIFICACION_ENVIADA'
    | 'NOTIFICACION_FALLIDA'
    | 'NOTIFICACION_REENVIO_SOLICITADO';
  entidad: { tipo: 'NOTIFICACION'; id: string; etiqueta?: string };
  detalle: Record<string, unknown>;
}

export interface RegistroHistorial {
  registrar(evento: EventoNotificacion): Promise<void>;
}
