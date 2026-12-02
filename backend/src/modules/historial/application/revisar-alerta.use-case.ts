/**
 * RevisarAlertaUseCase (T080; FR-029, H2-E6): un Administrador del sistema marca una alerta de
 * integridad como revisada; deja de mostrarse a todos los administradores y la revisión queda en
 * el historial (ALERTA_INTEGRIDAD_REVISADA), en la misma transacción.
 * Revisar una alerta ya revisada no hace nada (dos administradores a la vez: un solo evento).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { ActorEvento } from '../domain/evento.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import type { RegistroEventos } from './verificar-integridad.use-case.js';

export interface DependenciasRevisarAlerta {
  verificaciones: RepositorioVerificaciones;
  historial: RegistroEventos;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class RevisarAlertaUseCase {
  constructor(private readonly d: DependenciasRevisarAlerta) {}

  async ejecutar(cmd: { alertaId: string; actor: ActorEvento & { id: string } }): Promise<void> {
    const { verificaciones, historial, uow, reloj } = this.d;
    await uow.ejecutar(async () => {
      const revision = await verificaciones.revisarAlerta(
        cmd.alertaId,
        cmd.actor.id,
        reloj.ahora(),
      );
      if (revision.resultado === 'NO_EXISTE') {
        throw new NoEncontradoError('La alerta de integridad no existe.');
      }
      if (revision.resultado === 'YA_REVISADA') return;

      const { alerta } = revision;
      await historial.registrarEvento({
        actor: cmd.actor,
        accion: 'ALERTA_INTEGRIDAD_REVISADA',
        entidad: { tipo: 'HISTORIAL', id: alerta.id, etiqueta: 'Alerta de integridad' },
        detalle: {
          verificacionId: alerta.verificacionId,
          estado: alerta.estado,
          primeraSecuenciaAfectada:
            alerta.primeraSecuenciaAfectada === null
              ? null
              : Number(alerta.primeraSecuenciaAfectada),
          hallazgos: alerta.hallazgos,
        },
      });
    });
  }
}
