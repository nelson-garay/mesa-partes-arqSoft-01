/**
 * Lectura de conteos del reporte (T018; ADR-018, ADR-019, ADR-020; data-model §1 y §3).
 *
 * UNA sola sentencia de solo lectura, dentro de `BEGIN READ ONLY`, que cuenta expedientes por
 * combinación de tres HECHOS (¿tiene registro de archivo?, ¿tiene alguna respuesta?, ¿tiene alguna
 * derivación?). **No calcula el estado**: la precedencia vive en el dominio (`estado-reporte.ts`).
 *
 * Lee cuatro tablas de otros esquemas y ocho columnas, nada más (excepción declarada a la regla 3 del
 * C4 nivel 3; dependency-cruiser no la ve, por eso `sql-tablas-permitidas.test.ts` la vigila):
 *   recepcion.expediente (id, recibido_en) · derivacion.archivo_expediente (expediente_id)
 *   respuestas.respuesta (expediente_id) · derivacion.derivacion (expediente_id, area_origen_id,
 *   area_destino_id, archivada_en). Ninguna columna personal.
 *
 * El periodo es un rango sargable sobre `recibido_en` con los extremos convertidos a instantes de Lima;
 * la función va sobre el parámetro, nunca sobre la columna (ADR-020).
 */
import type pg from 'pg';
import type { Alcance } from '../domain/alcance-tipos.js';
import type { ConteoPorHechos } from '../domain/estado-reporte.js';
import type { Periodo } from '../domain/periodo.js';
import type { LecturaDeConteos } from '../domain/puertos.js';

const LIMA = 'America/Lima';

const SELECCION = `SELECT
         EXISTS (SELECT 1 FROM derivacion.archivo_expediente a WHERE a.expediente_id = e.id) AS archivado,
         EXISTS (SELECT 1 FROM respuestas.respuesta r WHERE r.expediente_id = e.id) AS con_respuesta,
         EXISTS (SELECT 1 FROM derivacion.derivacion d WHERE d.expediente_id = e.id) AS con_derivacion,
         count(*)::int AS cantidad
    FROM recepcion.expediente e
   WHERE e.recibido_en >= ($1::date)::timestamp AT TIME ZONE '${LIMA}'
     AND e.recibido_en <  ($2::date)::timestamp AT TIME ZONE '${LIMA}'`;

const AGRUPACION = `
   GROUP BY 1, 2, 3`;

/** Todo el sistema (Operador sin filtro y Administrador). */
export const SQL_CONTEO_GLOBAL = `${SELECCION}${AGRUPACION}`;

/**
 * Un área: pertenencia al conjunto de expedientes con alguna derivación de esa área (destino u
 * origen), archivada o no (ADR-020). Es una semiunión, no un JOIN: un expediente con varias
 * derivaciones de la misma área se cuenta una vez (FR-012). Las dos ramas de `archivada_en` del
 * origen permiten al planificador combinar los dos índices parciales.
 */
export const SQL_CONTEO_POR_AREA = `${SELECCION}
     AND e.id IN (
           SELECT expediente_id FROM derivacion.derivacion WHERE area_destino_id = $3
           UNION
           SELECT expediente_id FROM derivacion.derivacion
            WHERE area_origen_id = $3 AND archivada_en IS NULL
           UNION
           SELECT expediente_id FROM derivacion.derivacion
            WHERE area_origen_id = $3 AND archivada_en IS NOT NULL)${AGRUPACION}`;

interface FilaDeConteo {
  archivado: boolean;
  con_respuesta: boolean;
  con_derivacion: boolean;
  cantidad: number;
}

export class PostgresLecturaDeConteos implements LecturaDeConteos {
  constructor(private readonly pool: Pick<pg.Pool, 'connect'>) {}

  async contarPorHechos(periodo: Periodo, alcance: Alcance): Promise<ConteoPorHechos[]> {
    const [sql, valores] =
      alcance.tipo === 'AREA'
        ? [SQL_CONTEO_POR_AREA, [periodo.desde, periodo.hasta, alcance.areaId]]
        : [SQL_CONTEO_GLOBAL, [periodo.desde, periodo.hasta]];

    const cliente = await this.pool.connect();
    try {
      await cliente.query('BEGIN READ ONLY');
      const { rows } = await cliente.query<FilaDeConteo>(sql, valores);
      await cliente.query('COMMIT');
      return rows.map((f) => ({
        archivado: f.archivado,
        conRespuesta: f.con_respuesta,
        conDerivacion: f.con_derivacion,
        cantidad: Number(f.cantidad),
      }));
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch {
        // La conexión ya falló; se propaga el error original.
      }
      throw error;
    } finally {
      cliente.release();
    }
  }
}
