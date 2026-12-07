/** Puerto RepositorioExpedientes (T048; data-model.md › expediente.*, administrado.*, documento.*). */
import type { DatosAdministrado } from './administrado.js';
import type { NuevoDocumento } from './documento.js';
import type { NuevoExpediente } from './expediente.js';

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

export interface RepositorioExpedientes {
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
