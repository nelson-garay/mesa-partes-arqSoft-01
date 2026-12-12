/** Puerto del repositorio de Respuestas (T021; data-model.md › respuesta.*, documento_respuesta.*). */
import type { DocumentoRespuesta } from './documento-respuesta.js';
import type { Respuesta } from './respuesta.js';

export interface RespuestaConDocumentos {
  respuesta: Respuesta;
  documentos: DocumentoRespuesta[];
}

export interface RepositorioRespuestas {
  /** Idempotencia: la respuesta que ese responsable ya registró con esa clave. */
  buscarPorClave(responsableId: string, clave: string): Promise<RespuestaConDocumentos | null>;
  buscar(id: string): Promise<Respuesta | null>;
  insertar(respuesta: Respuesta): Promise<void>;
  insertarDocumento(documento: DocumentoRespuesta): Promise<void>;
  /** De la más reciente a la más antigua. */
  deExpediente(expedienteId: string): Promise<RespuestaConDocumentos[]>;
  /** `null` si el documento no es de esa respuesta y expediente. */
  documento(
    expedienteId: string,
    respuestaId: string,
    documentoId: string,
  ): Promise<DocumentoRespuesta | null>;
}
