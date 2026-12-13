/** Puerto del repositorio de Observaciones (data-model.md › observacion.*, subsanacion.*). */
import type { AccionDeDocumento, ClaseDeDocumento, OrigenDeVersion } from './documento-version.js';
import type { Observacion } from './observacion.js';

/** Un documento incorporado por una subsanación (data-model.md › documento_subsanacion.*). */
export interface DocumentoSubsanacion {
  id: string;
  subsanacionId: string;
  expedienteId: string;
  orden: number;
  accion: AccionDeDocumento;
  clase: ClaseDeDocumento;
  reemplazaDocumentoId: string | null;
  reemplazaOrigen: OrigenDeVersion | null;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
  sha256: Buffer;
  /** Ruta relativa al volumen (`documentos/AAAA/MM/<id>`). */
  ruta: string;
  incorporadoEn: Date;
}

/** La subsanación que cierra una observación (data-model.md › subsanacion.*). */
export interface Subsanacion {
  id: string;
  observacionId: string;
  expedienteId: string;
  claveIdempotencia: string;
  recibidaEn: Date;
}

export interface ObservacionConSubsanacion {
  observacion: Observacion;
  /** `null` si la observación sigue vigente; su existencia la cierra (ADR-024). */
  subsanacion: { id: string; recibidaEn: Date; documentos: DocumentoSubsanacion[] } | null;
}

export interface RepositorioObservaciones {
  /** Idempotencia: la observación que ese responsable ya registró con esa clave. */
  buscarPorClave(responsableId: string, clave: string): Promise<Observacion | null>;
  /** La observación del expediente sin subsanar (a lo sumo una), o `null`. */
  vigenteDe(expedienteId: string): Promise<Observacion | null>;
  /** Número de la próxima observación del expediente (1 si no tiene). */
  siguienteNumero(expedienteId: string): Promise<number>;
  /** Lanza `ObservacionYaVigenteError` si la base rechaza la segunda vigente. */
  insertar(observacion: Observacion): Promise<void>;
  /** De la más reciente a la más antigua, con los documentos de cada subsanación. */
  deExpediente(expedienteId: string): Promise<ObservacionConSubsanacion[]>;

  // ---- Subsanación (fase B)
  /** Idempotencia de la subsanación: la que ese expediente ya registró con esa clave. */
  buscarSubsanacionPorClave(expedienteId: string, clave: string): Promise<Subsanacion | null>;
  /** Lanza `SinObservacionVigenteError` si la observación ya tenía su subsanación. */
  insertarSubsanacion(subsanacion: Subsanacion): Promise<void>;
  /** Lanza `ReemplazoNoVigenteError` si otra subsanación ya reemplazó esa versión. */
  insertarDocumento(documento: DocumentoSubsanacion): Promise<void>;
  /** Todos los documentos de subsanación del expediente, del más antiguo al más reciente. */
  documentosDeExpediente(expedienteId: string): Promise<DocumentoSubsanacion[]>;
  documentosDeSubsanacion(subsanacionId: string): Promise<DocumentoSubsanacion[]>;
  /** Una sola condición por subsanación y expediente: un documento ajeno o inexistente es `null`. */
  documento(
    expedienteId: string,
    subsanacionId: string,
    documentoId: string,
  ): Promise<DocumentoSubsanacion | null>;
}
