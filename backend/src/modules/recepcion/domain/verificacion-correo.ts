/**
 * VerificacionCorreo (T068; FR-004, research D6; data-model.md › verificacion_correo.*).
 * El código de 6 dígitos nunca se guarda: solo HMAC-SHA256(SECRETO_VERIFICACION, id ‖ código). El
 * token de envío (32 bytes al azar, base64url) tampoco: solo su SHA-256. Vence a los 10 minutos y
 * admite 5 intentos; el token vale 60 minutos y se consume una sola vez.
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { NoAutenticadoError, type MotivoCodigoVerificacion } from '../../../shared/errores.js';

export interface DatosVerificacion {
  id: string;
  /** En minúsculas. */
  correo: string;
  codigoHmac: Buffer;
  creadaEn: Date;
  codigoExpiraEn: Date;
  intentos: number;
  confirmadaEn: Date | null;
  tokenHash: Buffer | null;
  tokenExpiraEn: Date | null;
  usadaEn: Date | null;
  expedienteId: string | null;
  ip: string;
}

export interface ConfigVerificacion {
  secreto: Buffer;
  codigoMinutos: number;
  intentos: number;
  tokenMinutos: number;
}

export type ResultadoConfirmacion =
  | { confirmada: true; tokenEnvio: string; tokenExpiraEn: Date }
  | {
      confirmada: false;
      motivo: MotivoCodigoVerificacion;
      intentosRestantes: number;
    };

const MINUTO = 60_000;

export const hmacCodigo = (secreto: Buffer, id: string, codigo: string): Buffer =>
  createHmac('sha256', secreto).update(`${id}${codigo}`).digest();

/** SHA-256 del token tal como lo recibe el cliente (base64url → 32 bytes). */
export const hashToken = (tokenEnvio: string): Buffer =>
  createHash('sha256').update(Buffer.from(tokenEnvio, 'base64url')).digest();

/** 6 dígitos de `crypto.randomInt`, con ceros a la izquierda. */
export function generarCodigo(aleatorio: (maximo: number) => number = randomInt): string {
  return String(aleatorio(1_000_000)).padStart(6, '0');
}

export class VerificacionCorreo {
  private constructor(readonly datos: DatosVerificacion) {}

  static nueva(
    e: { id: string; correo: string; ip: string; codigo: string; ahora: Date },
    cfg: ConfigVerificacion,
  ): VerificacionCorreo {
    return new VerificacionCorreo({
      id: e.id,
      correo: e.correo.trim().toLowerCase(),
      codigoHmac: hmacCodigo(cfg.secreto, e.id, e.codigo),
      creadaEn: e.ahora,
      codigoExpiraEn: new Date(e.ahora.getTime() + cfg.codigoMinutos * MINUTO),
      intentos: 0,
      confirmadaEn: null,
      tokenHash: null,
      tokenExpiraEn: null,
      usadaEn: null,
      expedienteId: null,
      ip: e.ip,
    });
  }

  static desde(datos: DatosVerificacion): VerificacionCorreo {
    return new VerificacionCorreo(datos);
  }

  /**
   * Comprueba el código. Cambia el estado (intentos, token) aunque falle: quien la llama debe
   * guardar el resultado ANTES de informar el error.
   */
  confirmar(codigo: string, ahora: Date, cfg: ConfigVerificacion): ResultadoConfirmacion {
    const d = this.datos;
    const restantes = Math.max(0, cfg.intentos - d.intentos);
    if (d.confirmadaEn)
      return { confirmada: false, motivo: 'CODIGO_VENCIDO', intentosRestantes: restantes };
    if (d.intentos >= cfg.intentos) {
      return { confirmada: false, motivo: 'INTENTOS_AGOTADOS', intentosRestantes: 0 };
    }
    if (ahora > d.codigoExpiraEn) {
      return { confirmada: false, motivo: 'CODIGO_VENCIDO', intentosRestantes: restantes };
    }
    const esperado = hmacCodigo(cfg.secreto, d.id, codigo);
    if (!timingSafeEqual(esperado, d.codigoHmac)) {
      d.intentos += 1;
      return d.intentos >= cfg.intentos
        ? { confirmada: false, motivo: 'INTENTOS_AGOTADOS', intentosRestantes: 0 }
        : {
            confirmada: false,
            motivo: 'CODIGO_INCORRECTO',
            intentosRestantes: cfg.intentos - d.intentos,
          };
    }
    const token = randomBytes(32);
    d.confirmadaEn = ahora;
    d.tokenHash = createHash('sha256').update(token).digest();
    d.tokenExpiraEn = new Date(ahora.getTime() + cfg.tokenMinutos * MINUTO);
    return {
      confirmada: true,
      tokenEnvio: token.toString('base64url'),
      tokenExpiraEn: d.tokenExpiraEn,
    };
  }

  /** Confirmada, con el token vigente y sin usar. */
  tokenUsable(ahora: Date): boolean {
    const d = this.datos;
    return (
      d.confirmadaEn !== null &&
      d.tokenHash !== null &&
      d.usadaEn === null &&
      d.tokenExpiraEn !== null &&
      ahora <= d.tokenExpiraEn
    );
  }

  /** Marca el token como usado (un solo uso). */
  consumir(ahora: Date): void {
    if (!this.tokenUsable(ahora)) throw tokenInvalido();
    this.datos.usadaEn = ahora;
  }
}

export const tokenInvalido = () =>
  new NoAutenticadoError(
    'El enlace de verificación no es válido o ya venció. Verifique su correo nuevamente.',
    'TOKEN_INVALIDO',
  );

/** a***@dominio: lo único del correo que pueden mostrar los eventos (Ley 29733). */
export function enmascararCorreo(correo: string): string {
  const [usuario = '', dominio = ''] = correo.split('@');
  return `${usuario.slice(0, 1)}***@${dominio}`;
}
