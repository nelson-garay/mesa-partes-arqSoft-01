/** Puerto GeneradorCargo (T048; FR-016, FR-017, research D3). */
import type { ClaseDocumento } from './expediente.js';
import type { TipoDocumentoIdentidad } from './administrado.js';
import type { ClaseAdjunto } from './reglas-adjuntos.js';

export interface DatosCargo {
  institucion: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: Date;
  fechaPresentacion: string;
  tipoTramite?: {
    nombre: string;
    numeroVersion: number;
    requisitos: string[];
    costo: string;
    plazoDiasHabiles: number;
  };
  fueraDelCatalogo?: { clase: ClaseDocumento; asunto: string };
  administrado: {
    nombres: string;
    apellidos: string;
    tipoDocumento: TipoDocumentoIdentidad;
    numeroDocumento: string;
    razonSocial?: string;
    ruc?: string;
  };
  documentos: Array<{ nombre: string; clase: ClaseAdjunto; sha256Hex: string }>;
  sinVoucher: boolean;
  /** Solo en el primer cargo, si quien lo pide la entrega (FR-017). */
  claveConsulta?: string;
  /** Fecha de la reimpresión: lleva la leyenda y nunca la clave. */
  reimpresion?: Date;
}

export interface GeneradorCargo {
  generar(datos: DatosCargo): Promise<Buffer>;
}
