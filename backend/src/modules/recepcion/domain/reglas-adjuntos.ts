/**
 * Reglas de los adjuntos de un envío (T048; FR-005, FR-012, research D10).
 */
import {
  CargaMuyGrandeError,
  ReglaNegocioError,
  RequisitoFaltanteError,
} from '../../../shared/errores.js';

export type ClaseAdjunto = 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';

export interface AdjuntoParaReglas {
  id: string;
  clase: ClaseAdjunto;
  tamanoBytes: number;
  sha256: Buffer;
}

export function evaluarAdjuntos<T extends AdjuntoParaReglas>(e: {
  canal: 'VIRTUAL' | 'PRESENCIAL';
  conCosto: boolean;
  fueraDelCatalogo: boolean;
  adjuntos: T[];
  envioMaximoBytes: number;
}): { unicos: T[]; duplicados: T[]; sinVoucher: boolean } {
  // Un mismo archivo adjuntado dos veces cuenta una sola vez (caso límite; la huella lo reconoce).
  const vistos = new Set<string>();
  const unicos: T[] = [];
  const duplicados: T[] = [];
  for (const a of e.adjuntos) {
    const huella = a.sha256.toString('hex');
    if (vistos.has(huella)) duplicados.push(a);
    else {
      vistos.add(huella);
      unicos.push(a);
    }
  }

  if (!unicos.some((a) => a.clase !== 'VOUCHER')) {
    throw new ReglaNegocioError('Adjunte al menos un documento (su solicitud).', 'SIN_DOCUMENTOS');
  }
  const total = unicos.reduce((suma, a) => suma + a.tamanoBytes, 0);
  if (total > e.envioMaximoBytes) {
    const maximoMb = Math.round(e.envioMaximoBytes / (1024 * 1024));
    throw new CargaMuyGrandeError(
      'ENVIO_MUY_GRANDE',
      maximoMb,
      `Los archivos suman más de ${maximoMb} MB. Quite alguno o redúzcalos.`,
    );
  }

  const tieneVoucher = unicos.some((a) => a.clase === 'VOUCHER');
  const exigeVoucher = e.conCosto && !e.fueraDelCatalogo;
  if (exigeVoucher && !tieneVoucher && e.canal === 'VIRTUAL') {
    // FR-005: requisito del formulario, no rechazo del ingreso.
    throw new RequisitoFaltanteError(
      'VOUCHER_OBLIGATORIO',
      'Este trámite tiene costo: adjunte el voucher de pago para poder enviarlo.',
    );
  }
  // FR-012: en ventanilla se recibe igual y queda constancia.
  return { unicos, duplicados, sinVoucher: exigeVoucher && !tieneVoucher };
}
