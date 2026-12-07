/** Datos del administrado en el formulario (FR-019) y su validación antes de enviarlos. */
import type { TipoDocumentoIdentidad } from '../api/publico';

export interface DatosFormulario {
  tipoDocumento: TipoDocumentoIdentidad;
  numeroDocumento: string;
  nombres: string;
  apellidos: string;
  telefono: string;
  esEntidad: boolean;
  razonSocial: string;
  ruc: string;
}

export const DATOS_VACIOS: DatosFormulario = {
  tipoDocumento: 'DNI',
  numeroDocumento: '',
  nombres: '',
  apellidos: '',
  telefono: '',
  esEntidad: false,
  razonSocial: '',
  ruc: '',
};

const FORMATO_NUMERO: Record<TipoDocumentoIdentidad, [RegExp, string]> = {
  DNI: [/^[0-9]{8}$/, 'El DNI tiene 8 dígitos.'],
  CE: [/^[A-Z0-9]{9,12}$/i, 'El carné de extranjería tiene de 9 a 12 caracteres.'],
  PASAPORTE: [/^[A-Z0-9]{6,15}$/i, 'El pasaporte tiene de 6 a 15 caracteres.'],
};

/** Errores de forma, en palabras sencillas (el servidor vuelve a validar). */
export function validarDatos(d: DatosFormulario): string[] {
  const errores: string[] = [];
  const numero = d.numeroDocumento.trim();
  const [formato, mensaje] = FORMATO_NUMERO[d.tipoDocumento];
  if (!numero) errores.push('Escriba su número de documento.');
  else if (!formato.test(numero)) errores.push(mensaje);
  if (!d.nombres.trim()) errores.push('Escriba sus nombres.');
  if (!d.apellidos.trim()) errores.push('Escriba sus apellidos.');
  if (d.telefono.trim() && !/^\+?[0-9 -]{6,18}$/.test(d.telefono.trim())) {
    errores.push('El teléfono debe tener de 6 a 15 dígitos.');
  }
  if (d.esEntidad) {
    const hayRazon = d.razonSocial.trim() !== '';
    const hayRuc = d.ruc.trim() !== '';
    if (hayRazon !== hayRuc) errores.push('Indique la razón social y el RUC juntos.');
    else if (!hayRazon) errores.push('Indique la razón social y el RUC de la entidad.');
    else if (!/^[0-9]{11}$/.test(d.ruc.trim())) errores.push('El RUC tiene 11 dígitos.');
  }
  return errores;
}
