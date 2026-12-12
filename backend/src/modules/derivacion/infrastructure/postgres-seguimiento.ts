/**
 * crearSeguimientoPublico(pool) (T062; research D6). Solo lectura y SOLO las columnas permitidas:
 * nunca `indicaciones`, `responsable_*` ni documentos. El archivo llega en la fase 3 (migración
 * 012; T095): hasta entonces ningún expediente está archivado.
 */
import type pg from 'pg';
import type { SeguimientoPublico } from '../domain/seguimiento.js';

export function crearSeguimientoPublico(pool: pg.Pool): SeguimientoPublico {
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
        archivo: null,
      };
    },
  };
}
