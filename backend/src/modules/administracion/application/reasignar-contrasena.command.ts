/** Comando ReasignarContrasena (T097; contracts/openapi.yaml › PUT /usuarios/{id}/contrasena). */
export interface ReasignarContrasenaCommand {
  usuarioId: string;
  /** Versión leída por el administrador (If-Match, research D6). */
  version: number;
  contrasenaNueva: string;
}
