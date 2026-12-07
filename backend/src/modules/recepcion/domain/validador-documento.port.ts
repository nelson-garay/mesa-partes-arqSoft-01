/** Puerto ValidadorDocumento (T048; FR-007, research D1). */
import type { MotivoRechazoArchivo } from '../../../shared/errores.js';
import type { TipoMimeDocumento } from './documento.js';

export type ResultadoValidacion =
  | { aceptado: true; tipoMime: TipoMimeDocumento; tamanoBytes: number; sha256: Buffer }
  | {
      aceptado: false;
      motivo: MotivoRechazoArchivo;
      /** Entrada del ZIP que falló, si aplica. */
      entrada?: string;
      /** Bytes descomprimidos que se llegaron a leer (zip bombs). */
      bytesDescomprimidosLeidos?: number;
    };

export interface ValidadorDocumento {
  validar(contenido: Buffer): Promise<ResultadoValidacion>;
}
