/**
 * HistorialAdapter de Notificaciones (T044): traduce los eventos al módulo Historial por su
 * index.ts. Actor: el explícito; si no hay, el usuario en sesión; si tampoco, SISTEMA.
 */
import { usuarioActual } from '../../../shared/http/sesion.js';
import type { ActorEvento, ModuloHistorial } from '../../historial/index.js';
import type { EventoNotificacion, RegistroHistorial } from '../domain/registro-historial.port.js';

function actorDe(evento: EventoNotificacion): ActorEvento {
  if (evento.actor) return evento.actor;
  const usuario = usuarioActual();
  if (!usuario) return { tipo: 'SISTEMA' };
  return {
    tipo: 'USUARIO',
    id: usuario.id,
    nombreUsuario: usuario.nombreUsuario,
    rol: usuario.rol,
    areaId: usuario.areaId,
    areaNombre: usuario.areaNombre,
  };
}

export class HistorialAdapter implements RegistroHistorial {
  constructor(private readonly historial: Pick<ModuloHistorial, 'registrarEvento'>) {}

  async registrar(evento: EventoNotificacion): Promise<void> {
    await this.historial.registrarEvento({
      actor: actorDe(evento),
      accion: evento.accion,
      entidad: evento.entidad,
      detalle: evento.detalle,
    });
  }
}
