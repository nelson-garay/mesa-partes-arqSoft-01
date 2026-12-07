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
  };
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

export interface RepositorioExpedientes {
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
}
