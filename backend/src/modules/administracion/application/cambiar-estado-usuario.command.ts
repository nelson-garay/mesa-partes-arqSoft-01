/** Comando CambiarEstadoUsuario (T096; contracts/openapi.yaml › PUT /usuarios/{id}/estado). */
import type { EstadoUsuario } from '../domain/usuario.js';

export interface CambiarEstadoUsuarioCommand {
  /** Administrador que hace el cambio (no puede desactivarse a sí mismo, FR-016). */
  actorId: string;
  usuarioId: string;
  /** Versión leída por el administrador (If-Match, research D6). */
  version: number;
  estado: EstadoUsuario;
}
