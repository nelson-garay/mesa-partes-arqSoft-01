/**
 * crearRespuestasDelArea(pool) (T087; ADR-015, FR-020): ¿el área ya respondió este expediente? Solo
 * lectura y solo se consulta con `ARCHIVO_EXIGE_RESPUESTA=true`. Derivación declara el puerto
 * (`RespuestasDelArea`) y `aplicacion.ts` le inyecta esta fábrica.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';

export interface RespuestasDelArea {
  haRespondido(expedienteId: string, areaId: string): Promise<boolean>;
}

export function crearRespuestasDelArea(pool: pg.Pool): RespuestasDelArea {
  return {
    async haRespondido(expedienteId, areaId) {
      const { rows } = await clienteActual(pool).query(
        `SELECT 1 FROM respuestas.respuesta WHERE expediente_id = $1 AND area_id = $2 LIMIT 1`,
        [expedienteId, areaId],
      );
      return rows.length > 0;
    },
  };
}
