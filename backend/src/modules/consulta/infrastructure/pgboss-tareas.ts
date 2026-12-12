/**
 * Tarea de limpieza de contadores con pg-boss (T066; research D2). Sin reintentos: la siguiente
 * ejecución repite el trabajo, y si no corre solo crece la tabla (nada se rompe).
 */
import type { PgBoss } from 'pg-boss';

export const COLA_LIMPIEZA_CONTADORES = 'consulta.limpiar-contadores';
const ZONA_HORARIA = 'America/Lima';

export class PgbossTareasConsulta {
  constructor(
    private readonly tareas: PgBoss,
    private readonly opciones: { sondeoSegundos?: number } = {},
  ) {}

  async registrarLimpieza(cron: string, limpiar: () => Promise<unknown>): Promise<void> {
    await this.tareas.createQueue(COLA_LIMPIEZA_CONTADORES, {
      retryLimit: 0,
      expireInSeconds: 600,
    });
    await this.tareas.schedule(COLA_LIMPIEZA_CONTADORES, cron, {}, { tz: ZONA_HORARIA });
    await this.tareas.work(
      COLA_LIMPIEZA_CONTADORES,
      { batchSize: 1, pollingIntervalSeconds: this.opciones.sondeoSegundos ?? 2 },
      async () => {
        await limpiar();
      },
    );
  }
}
