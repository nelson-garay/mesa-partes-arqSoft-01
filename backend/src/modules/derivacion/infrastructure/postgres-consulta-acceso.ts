/**
 * Consulta de acceso por expediente, solo lectura (T021; ADR-015, research D5, D7 y D16). Solo
 * necesita el pool, así que se crea antes que los demás módulos. Se ejecuta en la transacción
 * abierta si la hay (ADR-011) y no guarda nada: la regla se evalúa en cada petición.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { calcularAcceso, type ConsultaAcceso } from '../domain/acceso.js';
import type { Finalidad } from '../domain/finalidad.js';

export function crearConsultaAcceso(pool: pg.Pool): ConsultaAcceso {
  /**
   * Finalidades de las derivaciones vigentes del área (índice derivacion_vigente_por_area) y si el
   * expediente está archivado (la marca `archivada_en` se escribe en todas sus derivaciones).
   */
  async function vigentes(
    expedienteId: string,
    areaId: string,
  ): Promise<{ finalidades: Finalidad[]; archivado: boolean }> {
    const { rows } = await clienteActual(pool).query<{
      finalidad: Finalidad;
      archivado: boolean | null;
    }>(
      `SELECT finalidad, archivada_en IS NOT NULL AS archivado FROM derivacion.derivacion
        WHERE expediente_id = $1 AND area_destino_id = $2
          AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')`,
      [expedienteId, areaId],
    );
    return {
      finalidades: rows.map((r) => r.finalidad),
      archivado: rows.some((r) => r.archivado === true),
    };
  }

  return {
    async tieneDerivacionVigente(expedienteId, areaId) {
      return (await vigentes(expedienteId, areaId)).finalidades.length > 0;
    },
    async accesoDeArea(expedienteId, areaId) {
      const { finalidades, archivado } = await vigentes(expedienteId, areaId);
      return { ...calcularAcceso(finalidades), ...(archivado ? { archivado: true as const } : {}) };
    },
    async contarPendientesDeAccion(areaId) {
      const { rows } = await clienteActual(pool).query<{ total: number }>(
        `SELECT count(*)::int AS total FROM derivacion.derivacion
          WHERE area_destino_id = $1
            AND archivada_en IS NULL
            AND (estado = 'PENDIENTE_RECEPCION'
                 OR (estado = 'RECIBIDA' AND finalidad = 'ATENCION'))`,
        [areaId],
      );
      return rows[0]!.total;
    },
  };
}
