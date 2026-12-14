/**
 * Condición «observado» como hecho leído por un puerto (ADR-028, FR-008). Solo necesita el pool, así
 * que se crea al principio de `aplicacion.ts` y se inyecta a Derivación y Recepción (fases D y E): ellos
 * declaran su puerto y no importan este módulo. «Observado» no se guarda: se deduce de que exista una
 * observación sin subsanación.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';

export interface CondicionObservado {
  /** Cuáles de estos expedientes (máx. 50) tienen una observación vigente. Una sola consulta. */
  observadosEntre(expedienteIds: string[]): Promise<Set<string>>;
}

export function crearCondicionObservado(pool: pg.Pool): CondicionObservado {
  return {
    async observadosEntre(expedienteIds) {
      if (expedienteIds.length === 0) return new Set();
      const { rows } = await clienteActual(pool).query<{ expediente_id: string }>(
        `SELECT DISTINCT o.expediente_id FROM observaciones.observacion o
          WHERE o.expediente_id = ANY($1::uuid[])
            AND NOT EXISTS (SELECT 1 FROM observaciones.subsanacion s WHERE s.observacion_id = o.id)`,
        [expedienteIds],
      );
      return new Set(rows.map((f) => f.expediente_id));
    },
  };
}
