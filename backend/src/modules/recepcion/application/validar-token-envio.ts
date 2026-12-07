/**
 * Valida el token de envío (X-Token-Envio) ANTES de recibir un archivo o de armar el registro
 * (research D6): existe, está confirmado, vigente y sin usar. Devuelve su SHA-256 (el dueño de los
 * adjuntos) y la verificación.
 */
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import { hashToken, tokenInvalido, type VerificacionCorreo } from '../domain/verificacion-correo.js';

const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export class ValidarTokenEnvio {
  constructor(
    private readonly deps: { verificaciones: RepositorioVerificaciones; reloj: Reloj },
  ) {}

  /**
   * `permitirUsado`: para la presentación, que debe poder RESPONDER un envío repetido con el token
   * ya consumido (research D8); su uso único lo comprueba el registro, dentro de la transacción.
   */
  async ejecutar(
    token: string | undefined,
    opciones: { permitirUsado?: boolean } = {},
  ): Promise<{ tokenHash: Buffer; verificacion: VerificacionCorreo }> {
    if (!token || !FORMATO_TOKEN.test(token)) throw tokenInvalido();
    const tokenHash = hashToken(token);
    const verificacion = await this.deps.verificaciones.buscarPorTokenHash(tokenHash);
    if (!verificacion) throw tokenInvalido();
    if (!opciones.permitirUsado && !verificacion.tokenUsable(this.deps.reloj.ahora())) {
      throw tokenInvalido();
    }
    return { tokenHash, verificacion };
  }
}
