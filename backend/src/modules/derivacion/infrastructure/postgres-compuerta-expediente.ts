/**
 * Compuerta por expediente, PostgreSQL (T026; ADR-011, research D11). Solo necesita el pool, así
 * que se crea antes que los módulos. `adquirir` toma el MISMO bloqueo asesor que 003
 * (`derivacion:<id>`) y lee la situación dentro de la transacción abierta; fuera de una, falla.
 */
import type pg from 'pg';
import { clienteActual, hayTransaccionAbierta } from '../../../shared/db/pool.js';
import {
  estadoDeArea,
  type CompuertaExpediente,
  type FilaVigente,
} from '../domain/compuerta-expediente.js';

export function crearCompuertaExpediente(pool: pg.Pool): CompuertaExpediente {
  // T091A: el valor real, leído de la marca `archivada_en` dentro del bloqueo (migración 012).
  async function leerArchivado(expedienteId: string): Promise<boolean> {
    const { rows } = await clienteActual(pool).query<{ archivado: boolean }>(
      `SELECT EXISTS (
                SELECT 1 FROM derivacion.derivacion
                 WHERE expediente_id = $1 AND archivada_en IS NOT NULL
              ) AS archivado`,
      [expedienteId],
    );
    return rows[0]?.archivado === true;
  }

  async function leer(expedienteId: string, areaId: string) {
    const { rows } = await clienteActual(pool).query<FilaVigente>(
      `SELECT finalidad, estado FROM derivacion.derivacion
        WHERE expediente_id = $1 AND area_destino_id = $2
          AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')`,
      [expedienteId, areaId],
    );
    return estadoDeArea(rows, await leerArchivado(expedienteId));
  }

  async function tomarBloqueo(expedienteId: string): Promise<void> {
    if (!hayTransaccionAbierta()) {
      throw new Error('La compuerta del expediente debe usarse dentro de una unidad de trabajo');
    }
    await clienteActual(pool).query(
      `SELECT pg_advisory_xact_lock(hashtextextended('derivacion:' || $1::text, 0))`,
      [expedienteId],
    );
  }

  return {
    async adquirir(expedienteId, areaId) {
      await tomarBloqueo(expedienteId);
      return leer(expedienteId, areaId);
    },
    async bloquear(expedienteId) {
      await tomarBloqueo(expedienteId);
      return { archivado: await leerArchivado(expedienteId) };
    },
    consultar: leer,
  };
}
