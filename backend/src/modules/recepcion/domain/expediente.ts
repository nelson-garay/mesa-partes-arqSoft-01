/**
 * Expediente (T048; data-model.md › expediente.*): un ingreso recibido. Es del catálogo (con su
 * condición congelada, FR-018) o está fuera de él (clase y asunto, FR-011).
 */
import { DatosInvalidosError } from '../../../shared/errores.js';
import type { CanalIngreso, ModoFechaPresentacion } from './fecha-presentacion.js';

export type ClaseDocumento = 'OFICIO' | 'DOCUMENTO_EXTERNO' | 'DENUNCIA' | 'OTRO';
export const CLASES_DOCUMENTO: readonly ClaseDocumento[] = [
  'OFICIO',
  'DOCUMENTO_EXTERNO',
  'DENUNCIA',
  'OTRO',
];

export type ObjetoDelIngreso =
  | { tipoTramiteId: string; fueraDelCatalogo?: undefined }
  | { fueraDelCatalogo: { clase: ClaseDocumento; asunto: string }; tipoTramiteId?: undefined };

/** data-model.md › expediente.condiciones: copia inmutable de lo congelado. */
export interface CondicionesCongeladas {
  nombreTipo: string;
  numeroVersion: number;
  requisitos: string[];
  costo: string;
  plazoDiasHabiles: number;
  areaDestinoId: string;
}

export interface NuevoExpediente {
  id: string;
  codigo: string;
  anio: number;
  correlativo: number;
  canal: CanalIngreso;
  recibidoEn: Date;
  fechaPresentacion: string;
  reglaFechaPresentacion: ModoFechaPresentacion;
  tipoTramiteId: string | null;
  condicionTipoTramiteId: string | null;
  condiciones: CondicionesCongeladas | null;
  claseDocumento: ClaseDocumento | null;
  asunto: string | null;
  sinVoucher: boolean;
  claveConsultaHash: string;
  claveIdempotencia: string;
  registradoPor: string | null;
}

/** Valida el objeto del ingreso: o un tipo del catálogo, o clase y asunto (FR-011). */
export function validarObjetoDelIngreso(o: {
  tipoTramiteId?: string;
  fueraDelCatalogo?: { clase: ClaseDocumento; asunto: string };
}): void {
  const delCatalogo = o.tipoTramiteId !== undefined;
  const fuera = o.fueraDelCatalogo !== undefined;
  if (delCatalogo === fuera) {
    throw new DatosInvalidosError(
      'tipoTramiteId',
      'Elija un tipo de trámite del catálogo o "Otro documento (fuera del catálogo)", no ambos.',
    );
  }
  if (o.fueraDelCatalogo) {
    if (!CLASES_DOCUMENTO.includes(o.fueraDelCatalogo.clase)) {
      throw new DatosInvalidosError('clase', 'La clase del documento no es válida.');
    }
    const asunto = o.fueraDelCatalogo.asunto.trim();
    if (asunto.length < 3 || asunto.length > 300) {
      throw new DatosInvalidosError('asunto', 'El asunto debe tener entre 3 y 300 caracteres.');
    }
  }
}
