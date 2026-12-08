/**
 * Datos del administrado (T048; FR-019, Ley 29733; data-model.md › administrado.*).
 */
import { DatosInvalidosError, type ErrorDeCampo } from '../../../shared/errores.js';

export type TipoDocumentoIdentidad = 'DNI' | 'CE' | 'PASAPORTE';

export interface DatosAdministrado {
  tipoDocumento: TipoDocumentoIdentidad;
  numeroDocumento: string;
  nombres: string;
  apellidos: string;
  correo?: string;
  telefono?: string;
  razonSocial?: string;
  ruc?: string;
}

const FORMATO_NUMERO: Record<TipoDocumentoIdentidad, RegExp> = {
  DNI: /^[0-9]{8}$/,
  CE: /^[A-Z0-9]{9,12}$/,
  PASAPORTE: /^[A-Z0-9]{6,15}$/,
};

/** Normaliza (espacios, mayúsculas del número, correo en minúsculas) y valida. */
export function normalizarAdministrado(d: DatosAdministrado): DatosAdministrado {
  const n: DatosAdministrado = {
    tipoDocumento: d.tipoDocumento,
    numeroDocumento: d.numeroDocumento.trim().toUpperCase(),
    nombres: d.nombres.trim().replace(/\s+/g, ' '),
    apellidos: d.apellidos.trim().replace(/\s+/g, ' '),
    ...(d.correo?.trim() ? { correo: d.correo.trim().toLowerCase() } : {}),
    ...(d.telefono?.trim() ? { telefono: d.telefono.trim().replace(/[\s-]/g, '') } : {}),
    ...(d.razonSocial?.trim() ? { razonSocial: d.razonSocial.trim().replace(/\s+/g, ' ') } : {}),
    ...(d.ruc?.trim() ? { ruc: d.ruc.trim() } : {}),
  };
  const errores: ErrorDeCampo[] = [];
  const formato = FORMATO_NUMERO[n.tipoDocumento];
  if (!formato) errores.push({ campo: 'tipoDocumento', mensaje: 'Use DNI, CE o PASAPORTE.' });
  else if (!formato.test(n.numeroDocumento)) {
    errores.push({
      campo: 'numeroDocumento',
      mensaje: `El número no tiene el formato de ${n.tipoDocumento}.`,
    });
  }
  for (const campo of ['nombres', 'apellidos'] as const) {
    if (n[campo].length < 1 || n[campo].length > 100) {
      errores.push({ campo, mensaje: 'Debe tener entre 1 y 100 caracteres.' });
    }
  }
  if (n.correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(n.correo)) {
    errores.push({ campo: 'correo', mensaje: 'El correo no es válido.' });
  }
  if (n.telefono && !/^\+?[0-9]{6,15}$/.test(n.telefono)) {
    errores.push({ campo: 'telefono', mensaje: 'Use de 6 a 15 dígitos, con + opcional.' });
  }
  if ((n.razonSocial === undefined) !== (n.ruc === undefined)) {
    errores.push({ campo: 'ruc', mensaje: 'Indique la razón social y el RUC juntos.' });
  }
  if (n.ruc && !/^[0-9]{11}$/.test(n.ruc))
    errores.push({ campo: 'ruc', mensaje: 'El RUC tiene 11 dígitos.' });
  if (errores.length > 0) throw new DatosInvalidosError(errores);
  return n;
}

/** "<tipo> <número>": así identifica el historial al administrado (FR-028). */
export const identificacionAdministrado = (
  d: Pick<DatosAdministrado, 'tipoDocumento' | 'numeroDocumento'>,
) => `${d.tipoDocumento} ${d.numeroDocumento}`;
