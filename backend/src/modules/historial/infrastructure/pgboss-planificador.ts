/**
 * PgBossPlanificador (T078; FR-029; research D3). Una sola cola, `historial.verificar-integridad`:
 * - la tarea diaria, programada con HISTORIAL_VERIFICACION_CRON en la zona America/Lima; su
 *   trabajo no trae datos y crea una verificación PROGRAMADA con el id del trabajo;
 * - la verificación a pedido, encolada con el id de la verificación MANUAL ya creada.
 * El consumidor corre dentro del proceso de la API (research D3, "Worker"). Sin reintentos: si
 * una verificación falla, termina en ERROR con alerta; se vuelve a pedir si hace falta.
 */
import type { PgBoss } from 'pg-boss';
import type { PlanificadorTareas } from '../domain/planificador-tareas.port.js';

export const COLA_VERIFICACION = 'historial.verificar-integridad';
export const ZONA_HORARIA = 'America/Lima';

export interface DatosTareaVerificacion {
  /** Presente en las verificaciones a pedido; ausente en la programada. */
  verificacionId?: string;
}

export interface ManejadorVerificacion {
  /** Ejecuta la verificación a pedido ya creada. */
  aPedido(verificacionId: string): Promise<unknown>;
  /** Crea y ejecuta la verificación diaria con el id del trabajo de pg-boss. */
  programada(idTrabajo: string): Promise<unknown>;
}

export interface OpcionesPlanificador {
  /** HISTORIAL_VERIFICACION_CRON (por defecto, todos los días a las 02:00). */
  cron: string;
  /** Cada cuánto busca trabajos el consumidor (pg-boss: mínimo 0,5 s; por defecto 2 s). */
  sondeoSegundos?: number;
}

export class PgBossPlanificador implements PlanificadorTareas {
  constructor(
    private readonly tareas: PgBoss,
    private readonly opciones: OpcionesPlanificador,
  ) {}

  async encolarVerificacion(verificacionId: string): Promise<void> {
    const datos: DatosTareaVerificacion = { verificacionId };
    // El id del trabajo es el de la verificación (data-model.md › verificacion_integridad.id).
    const id = await this.tareas.send(COLA_VERIFICACION, datos, { id: verificacionId });
    if (id === null) throw new Error('pg-boss no aceptó la verificación de integridad');
  }

  /** Crea la cola, programa la tarea diaria y registra el consumidor. */
  async registrar(manejador: ManejadorVerificacion): Promise<void> {
    await this.tareas.createQueue(COLA_VERIFICACION, {
      retryLimit: 0,
      // Un historial grande tarda: hasta una hora antes de darla por vencida.
      expireInSeconds: 3600,
    });
    await this.tareas.schedule(COLA_VERIFICACION, this.opciones.cron, {}, { tz: ZONA_HORARIA });
    await this.tareas.work<DatosTareaVerificacion>(
      COLA_VERIFICACION,
      { batchSize: 1, pollingIntervalSeconds: this.opciones.sondeoSegundos ?? 2 },
      async ([trabajo]) => {
        if (!trabajo) return;
        if (trabajo.data.verificacionId) await manejador.aPedido(trabajo.data.verificacionId);
        else await manejador.programada(trabajo.id);
      },
    );
  }
}
