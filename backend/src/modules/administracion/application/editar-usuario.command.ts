/** Comando EditarUsuario (T094; contracts/openapi.yaml › PATCH /usuarios/{id}). */
export interface EditarUsuarioCommand {
  usuarioId: string;
  /** Versión leída por el administrador (If-Match, research D6). */
  version: number;
  nombreCompleto: string;
}
