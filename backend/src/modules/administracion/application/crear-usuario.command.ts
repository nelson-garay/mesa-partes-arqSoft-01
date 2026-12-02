/** Comando CrearUsuario (T093; contracts/openapi.yaml › POST /usuarios). */
export interface CrearUsuarioCommand {
  /** Administrador que crea la cuenta: queda en `asignacion.registrada_por`. */
  actorId: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: string;
  areaId: string;
  contrasenaInicial: string;
}
