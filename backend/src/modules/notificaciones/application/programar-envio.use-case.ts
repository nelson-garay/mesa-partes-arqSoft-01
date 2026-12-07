/**
 * ProgramarEnvioUseCase (T045; research D7, D13). Se llama DENTRO de la unidad de trabajo de
 * quien notifica: la fila `envio` y el trabajo de pg-boss se confirman o se revierten junto con su
 * operación. El contenido se cifra con el id del envío como AAD; el trabajo solo lleva el id.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { Cifrador } from '../domain/cifrador.port.js';
import type { ColaEnvios } from '../domain/cola-envios.port.js';
import { Envio } from '../domain/envio.js';
import type { RepositorioEnvios } from '../domain/envio.repository.js';
import {
  enmascararCorreo,
  serializarContenido,
  type MensajeCorreo,
} from '../domain/mensaje-correo.js';
import type { ActorExplicito, RegistroHistorial } from '../domain/registro-historial.port.js';

export interface OpcionesProgramar {
  /** Id generado por quien notifica antes de abrir su transacción (research D4). */
  envioId?: string;
  /** Actor del evento NOTIFICACION_PROGRAMADA; sin él, el usuario en sesión o SISTEMA. */
  actor?: ActorExplicito;
  /** Envío FALLIDO del que este es un reenvío (FR-024). */
  reenvioDe?: string;
}

export class ProgramarEnvioUseCase {
  constructor(
    private readonly deps: {
      envios: RepositorioEnvios;
      cifrador: Cifrador;
      cola: ColaEnvios;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
      generarId?: () => string;
    },
  ) {}

  async ejecutar(
    mensaje: MensajeCorreo,
    opciones: OpcionesProgramar = {},
  ): Promise<{ envioId: string }> {
    const id = opciones.envioId ?? (this.deps.generarId ?? uuidv7)();
    const contenidoCifrado = this.deps.cifrador.cifrar(serializarContenido(mensaje), id);
    const envio = Envio.nuevo({
      id,
      plantilla: mensaje.plantilla,
      destinatario: mensaje.destinatario,
      referencia: mensaje.referencia,
      contenidoCifrado,
      incluyeClave: mensaje.incluyeClave,
      ...(opciones.reenvioDe ? { reenvioDe: opciones.reenvioDe } : {}),
      creadoEn: this.deps.reloj.ahora(),
    });
    return this.deps.uow.ejecutar(async () => {
      await this.deps.envios.crear(envio);
      await this.deps.cola.encolar(id);
      await this.deps.historial.registrar({
        ...(opciones.actor ? { actor: opciones.actor } : {}),
        accion: 'NOTIFICACION_PROGRAMADA',
        entidad: { tipo: 'NOTIFICACION', id, etiqueta: mensaje.referencia.etiqueta },
        detalle: {
          plantilla: mensaje.plantilla,
          referencia: mensaje.referencia,
          destinatario: enmascararCorreo(envio.destinatario),
          incluyeClave: envio.incluyeClave,
          adjuntos: (mensaje.adjuntos ?? []).length,
          ...(opciones.reenvioDe ? { reenvioDe: opciones.reenvioDe } : {}),
        },
      });
      return { envioId: id };
    });
  }
}
