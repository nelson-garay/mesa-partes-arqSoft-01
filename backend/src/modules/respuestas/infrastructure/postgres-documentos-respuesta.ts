/**
 * Documentos de respuesta para la verificación periódica de Recepción (T029; FR-027, ADR-015).
 * Implementa el puerto `DocumentosExternos` que declara Recepción, sin importarlo: solo necesita el
 * pool. Solo lectura; entrega únicamente la ruta y la huella.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';

export interface DocumentosDeRespuesta {
  todosLosDocumentos(): Promise<Array<{ ruta: string; sha256: Buffer }>>;
}

export function crearDocumentosRespuesta(pool: pg.Pool): DocumentosDeRespuesta {
  return {
    async todosLosDocumentos() {
      const { rows } = await clienteActual(pool).query<{ ruta: string; sha256: Buffer }>(
        'SELECT ruta, sha256 FROM respuestas.documento_respuesta ORDER BY incorporado_en, id',
      );
      return rows;
    },
  };
}
