/** Comando CambiarAsignacion (T095; contracts/openapi.yaml › PUT /usuarios/{id}/asignacion). */
export interface CambiarAsignacionCommand {
  /** Administrador que hace el cambio: queda en `asignacion.registrada_por`. */
  actorId: string;
  usuarioId: string;
  /** Versión leída por el administrador (If-Match, research D6). */
  version: number;
  rol: string;
  areaId: string;
}
