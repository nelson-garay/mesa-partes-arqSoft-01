/**
 * Documentos de subsanación para la verificación periódica de Recepción (FR-027; ADR-026, ADR-015).
 * Implementa el puerto `DocumentosExternos` que declara Recepción, sin importarlo: solo necesita el
 * pool. Solo lectura; entrega únicamente la ruta y la huella. Sin esto, la tarea semanal informaría
 * los archivos de subsanación como huérfanos.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';

export interface DocumentosDeSubsanacion {
  todosLosDocumentos(): Promise<Array<{ ruta: string; sha256: Buffer }>>;
}

export function crearDocumentosSubsanacion(pool: pg.Pool): DocumentosDeSubsanacion {
  return {
    async todosLosDocumentos() {
      const { rows } = await clienteActual(pool).query<{ ruta: string; sha256: Buffer }>(
        `SELECT ruta, sha256 FROM observaciones.documento_subsanacion
          ORDER BY incorporado_en, id`,
      );
      return rows;
    },
  };
}
