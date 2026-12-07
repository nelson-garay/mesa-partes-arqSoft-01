/**
 * PgbossColaEnvios (T043, research D7). Cola `notificaciones.enviar-correo` con reintentos
 * crecientes (retryBackoff) y tope (retryDelayMax). `encolar` usa la opción `db` de `send()` con
 * el cliente de la unidad de trabajo: el trabajo se confirma o se revierte con la operación.
 */
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { clienteActual } from '../../../shared/db/pool.js';
import type { ColaEnvios } from '../domain/cola-envios.port.js';

export const COLA_ENVIOS = 'notificaciones.enviar-correo';

export interface DatosTrabajoEnvio {
  envioId: string;
}

export interface OpcionesCola {
  nombre?: string;
  reintentos: { limite: number; esperaSegundos: number; esperaMaximaSegundos?: number };
}

export class PgbossColaEnvios implements ColaEnvios {
  private creada: Promise<void> | null = null;
  readonly nombre: string;

  constructor(
    private readonly tareas: PgBoss,
    private readonly pool: pg.Pool,
    private readonly opciones: OpcionesCola,
  ) {
    this.nombre = opciones.nombre ?? COLA_ENVIOS;
  }

  /** Crea la cola una sola vez (pg-boss exige que exista antes de `send`). */
  asegurarCola(): Promise<void> {
    this.creada ??= (async () => {
      const r = this.opciones.reintentos;
      const politica = {
        retryLimit: r.limite,
        retryDelay: r.esperaSegundos,
        retryBackoff: true,
        ...(r.esperaMaximaSegundos === undefined ? {} : { retryDelayMax: r.esperaMaximaSegundos }),
        // Un envío SMTP no tarda más de un par de minutos.
        expireInSeconds: 300,
      };
      if (await this.tareas.getQueue(this.nombre))
        await this.tareas.updateQueue(this.nombre, politica);
      else await this.tareas.createQueue(this.nombre, politica);
    })().catch((error: unknown) => {
      this.creada = null;
      throw error;
    });
    return this.creada;
  }

  async encolar(envioId: string): Promise<void> {
    await this.asegurarCola();
    const cliente = clienteActual(this.pool);
    const id = await this.tareas.send(this.nombre, { envioId } satisfies DatosTrabajoEnvio, {
      db: {
        executeSql: async (texto: string, valores?: unknown[]) => {
          const { rows } = await cliente.query(texto, valores);
          return { rows };
        },
      },
    });
    if (id === null) throw new Error('pg-boss no aceptó el envío de correo');
  }
}
