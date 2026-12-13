/**
 * HistorialAdapter de Observaciones (ADR-030): el actor es el usuario en sesión, salvo que se indique
 * uno explícito (el administrado que subsana, fase B). Una actuación de personal sin sesión es un
 * defecto, no un caso: lanza un error.
 */
import { usuarioActual } from '../../../shared/http/sesion.js';
import type { ModuloHistorial } from '../../historial/index.js';
import type {
  ActorAdministrado,
  EventoObservacion,
  RegistroHistorial,
} from '../domain/registro-historial.port.js';

export class HistorialAdapter implements RegistroHistorial {
  constructor(private readonly historial: Pick<ModuloHistorial, 'registrarEvento'>) {}

  async registrar(evento: EventoObservacion, actor?: ActorAdministrado): Promise<void> {
    if (actor) {
      await this.historial.registrarEvento({
        actor: { tipo: actor.tipo, nombreUsuario: actor.nombreUsuario },
        accion: evento.accion,
        entidad: evento.entidad,
        detalle: evento.detalle,
      });
      return;
    }
    const usuario = usuarioActual();
    if (!usuario) throw new Error('Una actuación de Observaciones necesita un usuario en sesión');
    await this.historial.registrarEvento({
      actor: {
        tipo: 'USUARIO',
        id: usuario.id,
        nombreUsuario: usuario.nombreUsuario,
        rol: usuario.rol,
        areaId: usuario.areaId,
        areaNombre: usuario.areaNombre,
      },
      accion: evento.accion,
      entidad: evento.entidad,
      detalle: evento.detalle,
    });
  }
}
