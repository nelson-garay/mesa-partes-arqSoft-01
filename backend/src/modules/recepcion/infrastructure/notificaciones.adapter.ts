/** NotificacionesAdapter (T055): puerto Notificador → API pública de Notificaciones (su index.ts). */
import type { ModuloNotificaciones } from '../../notificaciones/index.js';
import type { MensajeNotificacion, Notificador } from '../domain/notificador.port.js';
import type { ActorRecepcion } from '../domain/registro-historial.port.js';

export class NotificacionesAdapter implements Notificador {
  constructor(
    private readonly notificaciones: Pick<
      ModuloNotificaciones,
      'programar' | 'enviosDe' | 'reenviar'
    >,
  ) {}

  enviosDe(referencia: { tipo: 'EXPEDIENTE'; id: string }) {
    return this.notificaciones.enviosDe(referencia);
  }

  reenviar(
    envioId: string,
    mensaje: MensajeNotificacion,
    opciones: { actor?: ActorRecepcion } = {},
  ) {
    return this.notificaciones.reenviar(envioId, mensaje, opciones);
  }

  programar(
    mensaje: MensajeNotificacion,
    opciones: { envioId?: string; actor?: ActorRecepcion } = {},
  ) {
    return this.notificaciones.programar(mensaje, opciones);
  }
}
