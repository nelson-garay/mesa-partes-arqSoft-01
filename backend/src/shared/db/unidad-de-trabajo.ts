/**
 * Unidad de trabajo (T026, ADR-011, research D8).
 * Comparte una sola transacción entre los repositorios de los módulos y el Historial mediante
 * AsyncLocalStorage, sin que los casos de uso conozcan `pg`. Así cada actuación y su evento se
 * confirman o se revierten juntos (Principio I, FR-027).
 */
import type pg from 'pg';
import type { Logger } from 'pino';
import { almacenTransaccion } from './pool.js';

/** Puerto que usan los casos de uso. */
export interface UnidadDeTrabajo {
  /** Abre una transacción, o reutiliza la que ya está abierta, y ejecuta `fn` dentro de ella. */
  ejecutar<T>(fn: () => Promise<T>): Promise<T>;
  /**
   * Programa una acción para después de confirmar la transacción vigente (borrar la caché,
   * anexar el ancla del historial…). Si la transacción se revierte, la acción no se ejecuta.
   * Un error en la acción se registra en el log y no deshace la operación ya confirmada.
   */
  despuesDeConfirmar(accion: () => Promise<void>): void;
}

export class UnidadDeTrabajoPg implements UnidadDeTrabajo {
  constructor(
    private readonly pool: pg.Pool,
    private readonly logger: Pick<Logger, 'error'>,
  ) {}

  async ejecutar<T>(fn: () => Promise<T>): Promise<T> {
    if (almacenTransaccion.getStore()) {
      return fn();
    }

    const cliente = await this.pool.connect();
    const contexto = { cliente, alConfirmar: [] as Array<() => Promise<void>> };
    let resultado: T;
    try {
      await cliente.query('BEGIN');
      resultado = await almacenTransaccion.run(contexto, fn);
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK').catch((errorRollback: unknown) => {
        this.logger.error({ err: errorRollback }, 'No se pudo revertir la transacción');
      });
      throw error;
    } finally {
      cliente.release();
    }

    // Fuera de la transacción: las acciones ven los datos ya confirmados.
    for (const accion of contexto.alConfirmar) {
      await this.ejecutarSinFallar(accion);
    }
    return resultado;
  }

  despuesDeConfirmar(accion: () => Promise<void>): void {
    const contexto = almacenTransaccion.getStore();
    if (contexto) {
      contexto.alConfirmar.push(accion);
    } else {
      // Sin transacción no hay nada que esperar: se ejecuta en cuanto se pueda.
      void this.ejecutarSinFallar(accion);
    }
  }

  private async ejecutarSinFallar(accion: () => Promise<void>): Promise<void> {
    try {
      await accion();
    } catch (error) {
      this.logger.error({ err: error }, 'Falló una acción posterior a la confirmación');
    }
  }
}
