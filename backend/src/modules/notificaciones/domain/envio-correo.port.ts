/** Puerto EnvioCorreo (ADR-005, ADR-013): lo implementa el adaptador SMTP. */
import type { AdjuntoCorreo } from './mensaje-correo.js';

export interface CorreoSaliente {
  destinatario: string;
  asunto: string;
  texto: string;
  html: string;
  adjuntos: AdjuntoCorreo[];
}

export interface EnvioCorreo {
  /** Lanza el error del servidor tal cual, para que lo clasifique `clasificarErrorSmtp`. */
  enviar(correo: CorreoSaliente): Promise<void>;
}
