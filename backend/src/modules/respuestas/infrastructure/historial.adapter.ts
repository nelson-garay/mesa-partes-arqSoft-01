/** HistorialAdapter de Respuestas (T027; research D7): el actor es el usuario en sesión. */
import { usuarioActual } from '../../../shared/http/sesion.js';
import type { ModuloHistorial } from '../../historial/index.js';
import type { EventoRespuesta, RegistroHistorial } from '../domain/registro-historial.port.js';

export class HistorialAdapter implements RegistroHistorial {
  constructor(private readonly historial: Pick<ModuloHistorial, 'registrarEvento'>) {}

  async registrar(evento: EventoRespuesta): Promise<void> {
    const usuario = usuarioActual();
    if (!usuario) throw new Error('Una actuación de Respuestas necesita un usuario en sesión');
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
