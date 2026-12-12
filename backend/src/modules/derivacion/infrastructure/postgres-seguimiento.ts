/**
 * crearSeguimientoPublico(pool) (T062; research D6). Solo lectura y SOLO las columnas permitidas:
 * nunca `indicaciones`, `responsable_*` ni documentos. El archivo sale de `archivo_expediente`
 * (migración 012; T095): solo cuándo y qué área archivó.
 */
import type pg from 'pg';
import type { SeguimientoPublico } from '../domain/seguimiento.js';

export function crearSeguimientoPublico(pool: pg.Pool): SeguimientoPublico {
  /** Solo la fecha y el área: nunca el motivo, quién archivó ni su rol (FR-014). */
  async function archivoDe(expedienteId: string) {
    const { rows } = await pool.query<{ archivado_en: Date; area_id: string }>(
      `SELECT archivado_en, area_id FROM derivacion.archivo_expediente WHERE expediente_id = $1`,
      [expedienteId],
    );
    return rows[0] ? { archivadoEn: rows[0].archivado_en, areaId: rows[0].area_id } : null;
  }

  return {
    async hechosDe(expedienteId) {
      const { rows } = await pool.query<{
        area_destino_id: string;
        finalidad: 'ATENCION' | 'CONOCIMIENTO';
        es_devolucion: boolean;
        creada_en: Date;
        recibida_en: Date | null;
        estado: string;
      }>(
        `SELECT area_destino_id, finalidad, es_devolucion, creada_en, recibida_en, estado
           FROM derivacion.derivacion
          WHERE expediente_id = $1
          ORDER BY creada_en, id`,
        [expedienteId],
      );
      return {
        derivaciones: rows.map((f) => ({
          areaDestinoId: f.area_destino_id,
          finalidad: f.finalidad,
          esDevolucion: f.es_devolucion,
          creadaEn: f.creada_en,
          recibidaEn: f.recibida_en,
          vigente: f.estado === 'PENDIENTE_RECEPCION' || f.estado === 'RECIBIDA',
        })),
        archivo: await archivoDe(expedienteId),
      };
    },
  };
}
