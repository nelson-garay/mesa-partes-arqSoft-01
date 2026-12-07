/**
 * Tareas pg-boss de Recepción (T074; research D10). `recepcion.limpiar-temporales` corre cada 30
 * minutos (hora de Lima) y borra los adjuntos temporales y las verificaciones vencidas. Sin
 * reintentos: la siguiente ejecución repite el trabajo.
 */
import type { PgBoss } from 'pg-boss';

export const COLA_LIMPIEZA = 'recepcion.limpiar-temporales';
export const COLA_VERIFICACION = 'recepcion.verificar-documentos';
const CADA_30_MINUTOS = '*/30 * * * *';
const ZONA_HORARIA = 'America/Lima';

export class PgbossTareasRecepcion {
  constructor(
    private readonly tareas: PgBoss,
    private readonly opciones: { sondeoSegundos?: number } = {},
  ) {}

  async registrarLimpieza(limpiar: () => Promise<unknown>): Promise<void> {
    await this.tareas.createQueue(COLA_LIMPIEZA, { retryLimit: 0, expireInSeconds: 600 });
    await this.tareas.schedule(COLA_LIMPIEZA, CADA_30_MINUTOS, {}, { tz: ZONA_HORARIA });
    await this.tareas.work(
      COLA_LIMPIEZA,
      { batchSize: 1, pollingIntervalSeconds: this.opciones.sondeoSegundos ?? 2 },
      async () => {
        await limpiar();
      },
    );
  }

  /** La verificación semanal de las huellas (FR-009): solo informa; nunca borra. */
  async registrarVerificacion(cron: string, verificar: () => Promise<unknown>): Promise<void> {
    await this.tareas.createQueue(COLA_VERIFICACION, { retryLimit: 0, expireInSeconds: 3600 });
    await this.tareas.schedule(COLA_VERIFICACION, cron, {}, { tz: ZONA_HORARIA });
    await this.tareas.work(
      COLA_VERIFICACION,
      { batchSize: 1, pollingIntervalSeconds: this.opciones.sondeoSegundos ?? 2 },
      async () => {
        await verificar();
      },
    );
  }
}
