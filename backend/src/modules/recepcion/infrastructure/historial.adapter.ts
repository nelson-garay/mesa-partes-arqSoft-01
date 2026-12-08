/**
 * HistorialAdapter de Recepción (T055; research D11, D12). Las actuaciones públicas SIEMPRE traen
 * su actor (ADMINISTRADO o ANONIMO): nunca se toma de la sesión, aunque la cookie del personal
 * llegue a /publico/*. Solo las del personal, sin actor, usan el usuario en sesión.
 */
import { usuarioActual } from '../../../shared/http/sesion.js';
import type { ActorEvento, ModuloHistorial } from '../../historial/index.js';
import type { EventoRecepcion, RegistroHistorial } from '../domain/registro-historial.port.js';

export class HistorialAdapter implements RegistroHistorial {
  constructor(private readonly historial: Pick<ModuloHistorial, 'registrarEvento'>) {}

  async registrar(evento: EventoRecepcion): Promise<void> {
    await this.historial.registrarEvento({
      actor: this.actorDe(evento),
      accion: evento.accion,
      entidad: evento.entidad,
      detalle: evento.detalle,
    });
  }

  private actorDe(evento: EventoRecepcion): ActorEvento {
    if (evento.actor) return evento.actor;
    const usuario = usuarioActual();
    if (!usuario) {
      throw new Error(
        'Una actuación de Recepción sin actor explícito necesita un usuario en sesión',
      );
    }
    return {
      tipo: 'USUARIO',
      id: usuario.id,
      nombreUsuario: usuario.nombreUsuario,
      rol: usuario.rol,
      areaId: usuario.areaId,
      areaNombre: usuario.areaNombre,
    };
  }
}
