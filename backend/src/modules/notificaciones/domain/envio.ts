/**
 * Entidad Envio (T039; data-model.md › envio.*). Estados (research D7):
 *   PENDIENTE ─envío aceptado─▶ ENVIADO
 *       ├─ rechazo del destinatario, contenido inválido o reintentos agotados ─▶ FALLIDO
 * El contenido cifrado no sobrevive al envío (research D13).
 */
import type { CausaFalloSmtp } from './clasificar-error-smtp.js';
import type { PlantillaCorreo, TipoReferencia } from './mensaje-correo.js';

export type EstadoEnvio = 'PENDIENTE' | 'ENVIADO' | 'FALLIDO';
export type CausaFallo = CausaFalloSmtp | 'CONTENIDO_INVALIDO';

const MAXIMO_ERROR = 500;

export interface DatosEnvio {
  id: string;
  plantilla: PlantillaCorreo;
  destinatario: string;
  referencia: { tipo: TipoReferencia; id: string; etiqueta: string };
  estado: EstadoEnvio;
  intentos: number;
  ultimoError: string | null;
  contenidoCifrado: Buffer | null;
  ultimaCausa: CausaFallo | null;
  incluyeClave: boolean;
  reenvioDe: string | null;
  creadoEn: Date;
  enviadoEn: Date | null;
  fallidoEn: Date | null;
}

export class Envio implements DatosEnvio {
  id!: string;
  plantilla!: PlantillaCorreo;
  destinatario!: string;
  referencia!: { tipo: TipoReferencia; id: string; etiqueta: string };
  estado!: EstadoEnvio;
  intentos!: number;
  ultimoError!: string | null;
  contenidoCifrado!: Buffer | null;
  ultimaCausa!: CausaFallo | null;
  incluyeClave!: boolean;
  reenvioDe!: string | null;
  creadoEn!: Date;
  enviadoEn!: Date | null;
  fallidoEn!: Date | null;

  private constructor(datos: DatosEnvio) {
    Object.assign(this, datos);
  }

  static nuevo(d: {
    id: string;
    plantilla: PlantillaCorreo;
    destinatario: string;
    referencia: { tipo: TipoReferencia; id: string; etiqueta: string };
    contenidoCifrado: Buffer;
    incluyeClave: boolean;
    reenvioDe?: string;
    creadoEn: Date;
  }): Envio {
    return new Envio({
      id: d.id,
      plantilla: d.plantilla,
      destinatario: d.destinatario.trim().toLowerCase(),
      referencia: d.referencia,
      estado: 'PENDIENTE',
      intentos: 0,
      ultimoError: null,
      contenidoCifrado: d.contenidoCifrado,
      ultimaCausa: null,
      incluyeClave: d.incluyeClave,
      reenvioDe: d.reenvioDe ?? null,
      creadoEn: d.creadoEn,
      enviadoEn: null,
      fallidoEn: null,
    });
  }

  static desdeDatos(datos: DatosEnvio): Envio {
    return new Envio(datos);
  }

  datos(): DatosEnvio {
    return {
      id: this.id,
      plantilla: this.plantilla,
      destinatario: this.destinatario,
      referencia: { ...this.referencia },
      estado: this.estado,
      intentos: this.intentos,
      ultimoError: this.ultimoError,
      contenidoCifrado: this.contenidoCifrado,
      ultimaCausa: this.ultimaCausa,
      incluyeClave: this.incluyeClave,
      reenvioDe: this.reenvioDe,
      creadoEn: this.creadoEn,
      enviadoEn: this.enviadoEn,
      fallidoEn: this.fallidoEn,
    };
  }

  registrarEnviado(ahora: Date): void {
    this.intentos += 1;
    this.estado = 'ENVIADO';
    this.enviadoEn = ahora;
    this.contenidoCifrado = null;
  }

  /**
   * Registra un intento fallido. El rechazo del destinatario es definitivo; el resto solo lo es
   * en el último intento. Devuelve si el envío quedó FALLIDO.
   */
  registrarFallo(f: {
    causa: CausaFalloSmtp;
    mensaje: string;
    ultimoIntento: boolean;
    ahora: Date;
  }): { definitivo: boolean } {
    this.intentos += 1;
    this.ultimoError = f.mensaje.slice(0, MAXIMO_ERROR);
    this.ultimaCausa = f.causa;
    const definitivo = f.causa === 'DESTINATARIO' || f.ultimoIntento;
    if (definitivo) this.marcarFallido(f.ahora);
    return { definitivo };
  }

  /** El contenido no se pudo descifrar con su AAD (copiado de otro envío o dañado, research D13). */
  registrarContenidoInvalido(ahora: Date): void {
    this.intentos += 1;
    this.ultimaCausa = 'CONTENIDO_INVALIDO';
    this.ultimoError = 'El contenido cifrado no corresponde a este envío.';
    this.marcarFallido(ahora);
  }

  puedeReenviarse(): boolean {
    return this.estado === 'FALLIDO';
  }

  private marcarFallido(ahora: Date): void {
    this.estado = 'FALLIDO';
    this.fallidoEn = ahora;
    this.contenidoCifrado = null;
  }
}
