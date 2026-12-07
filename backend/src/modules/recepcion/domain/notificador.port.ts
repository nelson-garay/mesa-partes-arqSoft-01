/** Puerto Notificador (T048): lo implementa el adaptador de Notificaciones (su index.ts). */
import type { ActorRecepcion } from './registro-historial.port.js';

export interface MensajeNotificacion {
  plantilla: 'CODIGO_VERIFICACION' | 'CARGO_RECEPCION';
  destinatario: string;
  referencia: { tipo: 'EXPEDIENTE' | 'VERIFICACION_CORREO'; id: string; etiqueta: string };
  asunto: string;
  texto: string;
  html: string;
  adjuntos?: Array<{ nombre: string; tipo: 'application/pdf'; contenido: Buffer }>;
  incluyeClave: boolean;
}

/** El estado de un envío, tal como lo ve el personal (FR-024). */
export interface EnvioDeNotificacion {
  id: string;
  estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO';
  intentos: number;
  ultimoError: string | null;
  causa: 'DESTINATARIO' | 'CONFIGURACION' | 'TEMPORAL' | 'CONTENIDO_INVALIDO' | null;
  creadoEn: Date;
  enviadoEn: Date | null;
  fallidoEn: Date | null;
  incluyeClave: boolean;
  reenvioDe: string | null;
}

export interface Notificador {
  /** Envíos de un expediente, del más reciente al más antiguo. */
  enviosDe(referencia: { tipo: 'EXPEDIENTE'; id: string }): Promise<EnvioDeNotificacion[]>;
  /** Un envío nuevo de uno FALLIDO, sin la clave (FR-017, FR-024). */
  reenviar(
    envioId: string,
    mensaje: MensajeNotificacion,
    opciones?: { actor?: ActorRecepcion },
  ): Promise<{ envioId: string }>;
  programar(
    mensaje: MensajeNotificacion,
    opciones?: { envioId?: string; actor?: ActorRecepcion },
  ): Promise<{ envioId: string }>;
}
