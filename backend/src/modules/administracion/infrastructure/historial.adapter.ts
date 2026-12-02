/**
 * HistorialAdapter (T042, T083): implementa los puertos RegistroHistorial y
 * ConsultaAlertasIntegridad con la API pública del módulo Historial. Si el evento no trae actor, usa el usuario en sesión con su rol y su área vigentes
 * en ese momento (FR-013, FR-026), tomados del contexto de la petición.
 */
import { usuarioActual } from '../../../shared/http/sesion.js';
import type { ActorEvento, ModuloHistorial } from '../../historial/index.js';
import type {
  ActorExplicito,
  AlertaIntegridadResumen,
  ConsultaAlertasIntegridad,
  EventoAdministracion,
  RegistroHistorial,
} from '../domain/registro-historial.port.js';

function actorDelEvento(actor: ActorExplicito | undefined): ActorEvento {
  if (actor) return actor;
  const usuario = usuarioActual();
  if (!usuario) {
    throw new Error(
      'No hay un usuario en sesión ni un actor explícito para registrar la actuación',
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

export class HistorialAdapter implements RegistroHistorial, ConsultaAlertasIntegridad {
  constructor(
    private readonly historial: Pick<ModuloHistorial, 'registrarEvento' | 'alertasPendientes'>,
  ) {}

  /** Alertas de integridad sin revisar (T083, FR-029). */
  pendientes(): Promise<AlertaIntegridadResumen[]> {
    return this.historial.alertasPendientes();
  }

  async registrar(evento: EventoAdministracion): Promise<void> {
    await this.historial.registrarEvento({
      actor: actorDelEvento(evento.actor),
      accion: evento.accion,
      entidad: evento.entidad,
      detalle: evento.detalle,
    });
  }
}
