/** Puerto RepositorioExpedientes (T048; data-model.md › expediente.*, administrado.*, documento.*). */
import type { DatosAdministrado } from './administrado.js';
import type { NuevoDocumento } from './documento.js';
import type { ClaseDocumento, CondicionesCongeladas, NuevoExpediente } from './expediente.js';
import type { TipoMimeDocumento } from './documento.js';
import type { ClaseAdjunto } from './reglas-adjuntos.js';

export interface ExpedienteRegistrado {
  id: string;
  codigo: string;
  correlativo: number;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: Date;
  fechaPresentacion: string;
  registradoPor: string | null;
}

export interface ResumenExpediente {
  id: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: Date;
  fechaPresentacion: string;
  tipoTramiteId: string | null;
  condicionTipoTramiteId: string | null;
  areaDestinoId: string | null;
  claseDocumento: 'OFICIO' | 'DOCUMENTO_EXTERNO' | 'DENUNCIA' | 'OTRO' | null;
  revisadoEn: Date | null;
  /** Se fija una sola vez, al derivar el ingreso (003). */
  derivadoEn: Date | null;
}

/** Un expediente con su administrado y sus documentos (para el cargo y su reimpresión). */
export interface ExpedienteCompleto {
  id: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: Date;
  fechaPresentacion: string;
  tipoTramiteId: string | null;
  condicionTipoTramiteId: string | null;
  condiciones: CondicionesCongeladas | null;
  claseDocumento: ClaseDocumento | null;
  asunto: string | null;
  sinVoucher: boolean;
  claveConsultaHash: string;
  administrado: {
    tipoDocumento: 'DNI' | 'CE' | 'PASAPORTE';
    numeroDocumento: string;
    nombres: string;
    apellidos: string;
    razonSocial?: string;
    ruc?: string;
    /** Solo los lee el personal (detalle, reenvío del cargo). */
    correo?: string;
    correoVerificado?: boolean;
    telefono?: string;
  };
  /** Solo en los ingresos virtuales (FR-026). */
  revisadoEn?: Date | null;
  revisadoPor?: string | null;
  derivadoEn?: Date | null;
  /** Se fija una sola vez al archivar (005): un expediente archivado es de solo lectura. */
  archivadoEn?: Date | null;
  documentos: Array<{
    id: string;
    clase: ClaseAdjunto;
    nombreOriginal: string;
    tipoMime: TipoMimeDocumento;
    tamanoBytes: number;
    sha256: Buffer;
    incorporadoEn: Date;
  }>;
}

export interface FiltrosBandeja {
  canal: 'VIRTUAL' | 'PRESENCIAL' | 'TODOS';
  revision: 'PENDIENTE' | 'REVISADO' | 'TODOS';
  /** Sin indicarlo, todos (003). */
  derivacion?: 'PENDIENTE' | 'DERIVADO' | 'TODOS';
  /** Fechas AAAA-MM-DD de la fecha de recepción, en la hora de Lima. */
  desde?: string;
  hasta?: string;
  tipoTramiteId?: string;
  codigo?: string;
  pagina: number;
  tamano: number;
}

export interface ItemBandeja {
  id: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: Date;
  tipoTramite: string | null;
  claseDocumento: ClaseDocumento | null;
  administrado: string;
  revisado: boolean;
  derivado: boolean;
}

/** Lo que muestra la bandeja de un área por cada expediente (003, research D7). */
export interface ResumenParaBandeja {
  /** Nombre o razón social. */
  administrado: string;
  tipoTramite: string | null;
  claseDocumento: ClaseDocumento | null;
}

export interface DocumentoGuardado {
  id: string;
  expedienteId: string;
  expedienteCodigo: string;
  /** El área de conocimiento no descarga el voucher (003, research D5). */
  clase: ClaseAdjunto;
  nombreOriginal: string;
  tipoMime: TipoMimeDocumento;
  sha256: Buffer;
  /** Ruta relativa al volumen, tal como se guardó al registrar. */
  ruta: string;
  /** Del expediente: decide si Mesa de Partes todavía puede descargarlo (003). */
  derivadoEn?: Date | null;
}

export interface RepositorioExpedientes {
  /** Del más antiguo al más reciente (FR-025). */
  buscarBandeja(filtros: FiltrosBandeja): Promise<{ elementos: ItemBandeja[]; total: number }>;
  /** Único UPDATE permitido sobre el expediente: revisado_en y revisado_por (data-model). */
  marcarRevisado(id: string, usuarioId: string, en: Date): Promise<void>;
  /** null si el documento no es de ese expediente. */
  obtenerDocumento(expedienteId: string, documentoId: string): Promise<DocumentoGuardado | null>;
  /** Todos los documentos con su ruta y su huella (verificación semanal). */
  todosLosDocumentos(): Promise<Array<{ id: string; ruta: string; sha256: Buffer }>>;
  /** null si el id no tiene formato de uuid o no existe. */
  obtenerCompleto(id: string): Promise<ExpedienteCompleto | null>;
  buscarPorIdempotencia(clave: string): Promise<ExpedienteRegistrado | null>;
  /** INSERT … ON CONFLICT (anio) DO UPDATE … RETURNING: bloquea el año hasta el commit (D4). */
  siguienteCorrelativo(anio: number): Promise<number>;
  insertar(
    expediente: NuevoExpediente,
    administrado: DatosAdministrado & { correoVerificado: boolean },
    documentos: NuevoDocumento[],
  ): Promise<void>;
  obtenerResumen(codigo: string): Promise<ResumenExpediente | null>;
  /**
   * Para la consulta pública (005, T064): el expediente por código con el hash de su clave. Es el
   * único lugar que lo expone, y solo para el verificador de Consulta.
   */
  localizarPorCodigo(codigo: string): Promise<{
    id: string;
    codigo: string;
    claveHash: string;
    recibidoEn: Date;
    tipoTramite: string | null;
  } | null>;
  /** null si el id no tiene formato de uuid o no existe. */
  obtenerResumenPorId(id: string): Promise<ResumenExpediente | null>;
  /** Una sola vez: si ya estaba derivado, ExpedienteYaDerivadoError. */
  marcarDerivado(id: string, usuarioId: string, en: Date): Promise<void>;
  /** Una sola vez (005): si ya estaba archivado, ExpedienteArchivadoError. */
  marcarArchivado(id: string, usuarioId: string, en: Date): Promise<void>;
  /** Una página de la bandeja de un área, en una sola consulta por clave primaria (D7). */
  resumenesPorIds(ids: string[]): Promise<Map<string, ResumenParaBandeja>>;
}
