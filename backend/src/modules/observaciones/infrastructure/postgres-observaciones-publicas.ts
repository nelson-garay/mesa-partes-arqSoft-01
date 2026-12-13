/**
 * Lectura pública de la observación vigente (ADR-028, T063; FR-015, FR-017). Cumple por estructura el
 * puerto `ObservacionesPublicas` que declara Consulta, sin importarlo. Solo lee la VIGENTE; los
 * documentos vigentes son los presentados al ingresar (por Recepción) y los de subsanaciones
 * anteriores, sin los reemplazados. Lista blanca: id, nombre, clase y fecha; sin huella ni ruta.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import { versionesVigentes } from '../domain/documento-version.js';
import type {
  DocumentoVigentePublico,
  ObservacionPublica,
} from '../domain/observaciones-publicas.js';

export interface ObservacionesPublicasDeObservaciones {
  vigenteDe(expedienteId: string): Promise<ObservacionPublica | null>;
  documentosVigentes(expedienteId: string): Promise<DocumentoVigentePublico[]>;
}

export function crearObservacionesPublicas(
  pool: pg.Pool,
  expedientes: Pick<ConsultaExpedientes, 'documentosPresentados'>,
): ObservacionesPublicasDeObservaciones {
  return {
    async vigenteDe(expedienteId) {
      const { rows } = await clienteActual(pool).query<{
        id: string;
        motivo: string;
        registrada_en: Date;
      }>(
        `SELECT o.id, o.motivo, o.registrada_en FROM observaciones.observacion o
          WHERE o.expediente_id = $1
            AND NOT EXISTS (SELECT 1 FROM observaciones.subsanacion s WHERE s.observacion_id = o.id)
          ORDER BY o.numero DESC LIMIT 1`,
        [expedienteId],
      );
      const f = rows[0];
      return f ? { id: f.id, motivo: f.motivo, registradaEn: f.registrada_en } : null;
    },

    async documentosVigentes(expedienteId) {
      const [presentados, { rows }] = await Promise.all([
        expedientes.documentosPresentados(expedienteId),
        clienteActual(pool).query<{
          id: string;
          clase: DocumentoVigentePublico['clase'];
          nombre_original: string;
          incorporado_en: Date;
          reemplaza_documento_id: string | null;
        }>(
          `SELECT id, clase, nombre_original, incorporado_en, reemplaza_documento_id
             FROM observaciones.documento_subsanacion
            WHERE expediente_id = $1 ORDER BY incorporado_en, orden, id`,
          [expedienteId],
        ),
      ]);
      return versionesVigentes(
        presentados.map((d) => ({
          id: d.id,
          clase: d.clase,
          nombre: d.nombreOriginal,
          incorporadoEn: d.incorporadoEn,
        })),
        rows.map((d) => ({
          id: d.id,
          clase: d.clase,
          nombre: d.nombre_original,
          incorporadoEn: d.incorporado_en,
          reemplazaDocumentoId: d.reemplaza_documento_id,
        })),
      ).map((v) => ({ id: v.id, nombre: v.nombre, clase: v.clase, presentadoEn: v.incorporadoEn }));
    },
  };
}
