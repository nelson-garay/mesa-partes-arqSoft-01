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

export interface Notificador {
  programar(
    mensaje: MensajeNotificacion,
    opciones?: { envioId?: string; actor?: ActorRecepcion },
  ): Promise<{ envioId: string }>;
}
