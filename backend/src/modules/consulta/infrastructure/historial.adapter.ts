/**
 * HistorialAdapter de Consulta (T064; research D7). El actor es SIEMPRE `ANONIMO` «administrado (sin
 * cuenta)»: nunca se toma de la sesión, aunque la cookie del personal llegue a /publico/*, y no se
 * inventa un documento de identidad que la consulta no conoce. Cada evento va en su propia
 * transacción: ya no hay una actuación que acompañar (la reserva de contadores se confirmó antes).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { ModuloHistorial } from '../../historial/index.js';
import type { EventoConsulta, RegistroHistorial } from '../domain/registro-historial.port.js';

export const ACTOR_ADMINISTRADO_SIN_CUENTA = 'administrado (sin cuenta)';

export class HistorialAdapter implements RegistroHistorial {
  constructor(
    private readonly historial: Pick<ModuloHistorial, 'registrarEvento'>,
    private readonly uow: UnidadDeTrabajo,
  ) {}

  registrar(evento: EventoConsulta): Promise<void> {
    return this.uow.ejecutar(async () => {
      await this.historial.registrarEvento({
        actor: { tipo: 'ANONIMO', nombreUsuario: ACTOR_ADMINISTRADO_SIN_CUENTA },
        accion: evento.accion,
        entidad: evento.entidad,
        detalle: evento.detalle,
      });
    });
  }
}
