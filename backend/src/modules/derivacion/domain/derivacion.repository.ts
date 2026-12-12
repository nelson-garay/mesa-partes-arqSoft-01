/** Persistencia de las derivaciones (T065, T097). Nada se borra (Principio II). */
import type {
  ArchivadoRegistrado,
  ArchivoExpediente,
  FiltrosArchivados,
} from './archivo-expediente.js';
import type { Derivacion } from './derivacion.js';
import type { EstadoDerivacion } from './estado-derivacion.js';
import type { Finalidad } from './finalidad.js';
import type { DerivacionDelExpediente, SituacionExpediente } from './situacion-expediente.js';

export interface Operacion {
  id: string;
  tipo: 'DERIVACION' | 'DEVOLUCION';
  usuarioId: string;
  claveIdempotencia: string;
  creadaEn: Date;
}

export interface DocumentoDerivacion {
  id: string;
  operacionId: string;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
  sha256: Buffer;
  ruta: string;
  incorporadoEn: Date;
  incorporadoPor: string;
}

export interface OperacionRegistrada {
  operacion: Operacion;
  derivaciones: Derivacion[];
  documento: DocumentoDerivacion | null;
}

/** Bandeja de un área (FR-009, FR-010; research D7). */
export interface FiltrosBandejaArea {
  areaId: string;
  /** PENDIENTES: la regla de `pendienteEnBandeja`. TODAS: cualquier estado. */
  vista: 'PENDIENTES' | 'TODAS';
  estado?: EstadoDerivacion;
  finalidad?: Finalidad;
  /** Fechas AAAA-MM-DD de la creación, en la hora de Lima. */
  desde?: string;
  hasta?: string;
  codigo?: string;
  pagina: number;
  tamano: number;
  /** FR-015 (research D8). */
  conocimientoConfirma: boolean;
  /**
   * FR-010: en Mesa de Partes, la vista por defecto incluye también las devoluciones recibidas
   * que aún no volvió a derivar.
   */
  incluirDevolucionesRecibidas: boolean;
}

/** Lo enviado por un área (FR-031; research D7). */
export interface FiltrosEnviados {
  areaId: string;
  estado?: EstadoDerivacion;
  /** Fechas AAAA-MM-DD de la creación, en la hora de Lima. */
  desde?: string;
  hasta?: string;
  codigo?: string;
  pagina: number;
  tamano: number;
}

export interface EnviadoRegistrado {
  derivacion: Derivacion;
  /** Si fue devuelta, el motivo escrito en la devolución (FR-020). */
  motivoDevolucion: string | null;
}

export interface RepositorioDerivaciones {
  /** Un solo cambio a la vez por expediente, hasta que termine la transacción (research D2). */
  bloquearExpediente(expedienteId: string): Promise<void>;
  buscarOperacion(usuarioId: string, clave: string): Promise<OperacionRegistrada | null>;
  deExpediente(expedienteId: string): Promise<DerivacionDelExpediente[]>;
  crearOperacion(operacion: Operacion): Promise<void>;
  insertar(derivacion: Derivacion): Promise<void>;
  insertarDocumento(documento: DocumentoDerivacion): Promise<void>;
  /** null si el id no existe o no tiene formato de uuid. */
  buscar(id: string): Promise<Derivacion | null>;
  /**
   * Guarda el nuevo estado solo si la fila sigue en `desde` (research D2). false: otra persona
   * actuó antes; no se cambió nada.
   */
  cambiarEstado(derivacion: Derivacion, desde: EstadoDerivacion): Promise<boolean>;
  /** De la más antigua a la más reciente. */
  bandeja(filtros: FiltrosBandejaArea): Promise<{ elementos: Derivacion[]; total: number }>;
  /** De la más reciente a la más antigua (FR-031). */
  enviados(filtros: FiltrosEnviados): Promise<{ elementos: EnviadoRegistrado[]; total: number }>;
  /** Todas las derivaciones del expediente, de la más antigua a la más reciente (FR-027). */
  recorridoDe(expedienteId: string): Promise<Derivacion[]>;
  /** Las derivaciones vigentes del área sobre el expediente (FR-026). */
  vigentesDeArea(expedienteId: string, areaId: string): Promise<Derivacion[]>;
  deOperacion(operacionId: string): Promise<Derivacion[]>;
  documentoDeOperacion(operacionId: string): Promise<DocumentoDerivacion | null>;

  // ---- Archivo (005, research D5)
  /** Las derivaciones del expediente y si está archivado, leídas bajo su bloqueo. */
  situacionDe(expedienteId: string): Promise<SituacionExpediente>;
  /** ¿Existe el acto de archivo del expediente? */
  estaArchivado(expedienteId: string): Promise<boolean>;
  archivoDe(expedienteId: string): Promise<ArchivoExpediente | null>;
  /** Inserta el acto; el expediente ya archivado lo rechaza la restricción única. */
  insertarArchivo(archivo: ArchivoExpediente): Promise<void>;
  /**
   * Fija `archivada_en` en TODAS las derivaciones del expediente que aún no la tienen (vigentes y
   * cerradas). Es la única escritura sobre ellas: no cambia estado ni datos de negocio. Devuelve
   * cuántas marcó.
   */
  marcarDerivacionesArchivadas(expedienteId: string, en: Date): Promise<number>;
  archivados(
    filtros: FiltrosArchivados,
  ): Promise<{ elementos: ArchivadoRegistrado[]; total: number }>;
}
