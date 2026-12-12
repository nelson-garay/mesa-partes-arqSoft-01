/** Lo que Derivación le pide a Recepción (T065, T097; research D1, D7 y D14). */
import type { ResumenExpediente } from './resumen-expediente.js';

/** Lo que la bandeja muestra de cada expediente, pedido por lote (research D7). */
export interface ResumenParaBandeja {
  administrado: string;
  tipoTramite: string | null;
  claseDocumento: string | null;
}

export interface DocumentoParaArea {
  id: string;
  clase: string;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
  sha256: Buffer;
  incorporadoEn: Date;
}

/** El expediente tal como lo ve un área con derivación vigente (sin la clave de consulta). */
export interface ExpedienteParaArea {
  id: string;
  codigo: string;
  canal: 'PRESENCIAL' | 'VIRTUAL';
  recibidoEn: Date;
  fechaPresentacion: string;
  condiciones: {
    condicionId: string;
    numeroVersion: number;
    nombreTipo: string;
    requisitos: string[];
    costo: string | null;
    plazoDiasHabiles: number;
  } | null;
  claseDocumento: string | null;
  asunto: string | null;
  sinVoucher: boolean;
  administrado: {
    tipoDocumento: string;
    numeroDocumento: string;
    nombres: string;
    apellidos: string;
    correo?: string;
    telefono?: string;
    razonSocial?: string;
    ruc?: string;
  };
  documentos: DocumentoParaArea[];
}

export interface ArchivoDescargado {
  contenido: Buffer;
  nombre: string;
  tipoMime: string;
  sha256: Buffer;
}

export interface ConsultaExpedientes {
  obtener(expedienteId: string): Promise<ResumenExpediente | null>;
  /** FR-032: marca como revisado un ingreso virtual que aún no lo esté. */
  marcarRevisadoSiFalta(expedienteId: string, usuarioId: string): Promise<boolean>;
  /** Se fija una sola vez; si ya estaba derivado, ExpedienteYaDerivadoError. */
  marcarDerivado(expedienteId: string, usuarioId: string, en: Date): Promise<void>;
  /** 005 (FR-021): se fija una sola vez, en la misma transacción del archivo. */
  marcarArchivado(expedienteId: string, usuarioId: string, en: Date): Promise<void>;
  /** A lo sumo 50 ids (una página de la bandeja). */
  resumenesPorIds(ids: string[]): Promise<Map<string, ResumenParaBandeja>>;
  /** Recepción registra EXPEDIENTE_CONSULTADO con origen DERIVACION y estas derivaciones. */
  detalleParaArea(
    expedienteId: string,
    contexto: { derivacionIds: string[] },
  ): Promise<ExpedienteParaArea | null>;
  documento(
    expedienteId: string,
    documentoId: string,
  ): Promise<{ id: string; clase: string } | null>;
  /** Recepción verifica la huella y registra DOCUMENTO_DESCARGADO (o DOCUMENTO_ALTERADO). */
  descargarDocumento(e: {
    expedienteId: string;
    documentoId: string;
    derivacionIds: string[];
  }): Promise<ArchivoDescargado>;
}
