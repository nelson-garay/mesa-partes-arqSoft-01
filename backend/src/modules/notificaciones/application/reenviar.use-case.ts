/**
 * ReenviarUseCase (T045, FR-024): un envío nuevo de uno FALLIDO, con el contenido nuevo que
 * entrega quien lo pide. Nunca lleva la clave de consulta (FR-017).
 */
import { ReglaNegocioError } from '../../../shared/errores.js';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { RepositorioEnvios } from '../domain/envio.repository.js';
import type { MensajeCorreo } from '../domain/mensaje-correo.js';
import type { ActorExplicito, RegistroHistorial } from '../domain/registro-historial.port.js';
import type { ProgramarEnvioUseCase } from './programar-envio.use-case.js';

export class ReenviarUseCase {
  constructor(
    private readonly deps: {
      envios: RepositorioEnvios;
      programar: Pick<ProgramarEnvioUseCase, 'ejecutar'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  ejecutar(
    envioId: string,
    mensaje: MensajeCorreo,
    opciones: { actor?: ActorExplicito } = {},
  ): Promise<{ envioId: string }> {
    return this.deps.uow.ejecutar(async () => {
      const original = await this.deps.envios.obtener(envioId, { bloquear: true });
      if (!original) throw new NoEncontradoError('El envío no existe.');
      if (!original.puedeReenviarse()) {
        throw new ReglaNegocioError(
          'Solo se puede reenviar un envío que quedó FALLIDO.',
          'ENVIO_NO_FALLIDO',
        );
      }
      const nuevo = await this.deps.programar.ejecutar(
        { ...mensaje, incluyeClave: false },
        { reenvioDe: original.id, ...(opciones.actor ? { actor: opciones.actor } : {}) },
      );
      await this.deps.historial.registrar({
        ...(opciones.actor ? { actor: opciones.actor } : {}),
        accion: 'NOTIFICACION_REENVIO_SOLICITADO',
        entidad: { tipo: 'NOTIFICACION', id: original.id, etiqueta: original.referencia.etiqueta },
        detalle: { nuevoEnvioId: nuevo.envioId, referencia: original.referencia },
      });
      return nuevo;
    });
  }
}
