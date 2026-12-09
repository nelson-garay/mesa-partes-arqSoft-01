/**
 * Documentos de derivación para la verificación semanal de Recepción (T180; FR-033, ADR-015).
 * Implementa el puerto `DocumentosExternos` que declara Recepción, sin importarlo como valor: solo
 * necesita el pool, así que se crea antes de los módulos. Solo lectura; no entrega el nombre
 * original ni ningún dato del administrado, solo la ruta y la huella.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';

export interface ConsultaDocumentos {
  todosLosDocumentos(): Promise<Array<{ ruta: string; sha256: Buffer }>>;
}

export function crearConsultaDocumentos(pool: pg.Pool): ConsultaDocumentos {
  return {
    async todosLosDocumentos() {
      const { rows } = await clienteActual(pool).query<{ ruta: string; sha256: Buffer }>(
        'SELECT ruta, sha256 FROM derivacion.documento_derivacion ORDER BY incorporado_en, id',
      );
      return rows;
    },
  };
}
