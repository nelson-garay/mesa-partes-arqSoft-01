/** Adaptador de Recepción para LecturaVerificada de Consulta (T064; ADR-012, ADR-015). */
import { DocumentoAlteradoError } from '../../../shared/errores.js';
import type { ModuloRecepcion } from '../../recepcion/index.js';
import {
  DocumentoNoVerificableError,
  type LecturaVerificada,
} from '../domain/lectura-verificada.port.js';

export class RecepcionLecturaAdapter implements LecturaVerificada {
  constructor(private readonly archivos: Pick<ModuloRecepcion['archivos'], 'leerVerificado'>) {}

  async leer(ruta: string, sha256: Buffer): Promise<Buffer> {
    try {
      return await this.archivos.leerVerificado(ruta, sha256);
    } catch (error) {
      if (error instanceof DocumentoAlteradoError) {
        throw new DocumentoNoVerificableError(error.faltante);
      }
      throw error;
    }
  }
}
