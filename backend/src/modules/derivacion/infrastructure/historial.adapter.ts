/** HistorialAdapter de Derivación (T068; research D12): el actor es el usuario en sesión. */
import { usuarioActual } from '../../../shared/http/sesion.js';
import type { ModuloHistorial } from '../../historial/index.js';
import type { EventoDerivacion, RegistroHistorial } from '../domain/registro-historial.port.js';

export class HistorialAdapter implements RegistroHistorial {
  constructor(private readonly historial: Pick<ModuloHistorial, 'registrarEvento'>) {}

  async registrar(evento: EventoDerivacion): Promise<void> {
    const usuario = usuarioActual();
    if (!usuario) throw new Error('Una actuación de Derivación necesita un usuario en sesión');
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
