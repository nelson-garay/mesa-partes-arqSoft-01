/** crearRespuestasPublicas(pool) (T063; research D4 y D6): solo lectura, columnas permitidas. */
import type pg from 'pg';
import type { RespuestasPublicas } from '../domain/respuestas-publicas.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRespuestasPublicas(pool: pg.Pool): RespuestasPublicas {
  return {
    async deExpediente(expedienteId) {
      const respuestas = await pool.query<{
        id: string;
        area_id: string;
        area_nombre: string;
        registrada_en: Date;
        texto: string;
      }>(
        `SELECT id, area_id, area_nombre, registrada_en, texto
           FROM respuestas.respuesta WHERE expediente_id = $1 ORDER BY registrada_en, id`,
        [expedienteId],
      );
      const documentos = await pool.query<{
        id: string;
        respuesta_id: string;
        nombre_original: string;
        tipo_mime: string;
        tamano_bytes: string | number;
      }>(
        `SELECT id, respuesta_id, nombre_original, tipo_mime, tamano_bytes
           FROM respuestas.documento_respuesta WHERE expediente_id = $1 ORDER BY incorporado_en, id`,
        [expedienteId],
      );
      return respuestas.rows.map((r) => ({
        id: r.id,
        areaId: r.area_id,
        areaNombre: r.area_nombre,
        registradaEn: r.registrada_en,
        texto: r.texto,
        documentos: documentos.rows
          .filter((d) => d.respuesta_id === r.id)
          .map((d) => ({
            id: d.id,
            nombre: d.nombre_original,
            tipoMime: d.tipo_mime,
            tamanoBytes: Number(d.tamano_bytes),
          })),
      }));
    },

    async documentoDeExpediente(expedienteId, documentoId) {
      // Un id con otra forma es la misma ausencia que un id inexistente (no un error de la base).
      if (!UUID.test(documentoId)) return null;
      const { rows } = await pool.query<{
        ruta: string;
        sha256: Buffer;
        nombre_original: string;
        tipo_mime: string;
      }>(
        `SELECT ruta, sha256, nombre_original, tipo_mime
           FROM respuestas.documento_respuesta WHERE id = $1 AND expediente_id = $2`,
        [documentoId, expedienteId],
      );
      const f = rows[0];
      return f
        ? { ruta: f.ruta, sha256: f.sha256, nombre: f.nombre_original, tipoMime: f.tipo_mime }
        : null;
    },
  };
}
