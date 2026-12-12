/**
 * Código y clave de la consulta (T056; research D4). La forma se valida SIEMPRE, pero una forma
 * inválida no abre un camino rápido: la consulta hace el mismo trabajo con valores de relleno.
 */
const FORMA_CODIGO = /^[A-Z0-9][A-Z0-9-]{2,38}$/;
const FORMA_CLAVE = /^[0-9A-Z]{12}$/;

/** Valores de relleno para una forma inválida: nunca coinciden con un expediente real. */
export const CODIGO_DE_RELLENO = 'EXP-SIN-FORMA';
export const CLAVE_DE_RELLENO = 'RELLENO00000';

/** Mismo criterio que la clave guardada por Recepción: sin guiones ni espacios y en mayúsculas. */
export const normalizarClaveIngresada = (texto: string) =>
  texto.toUpperCase().replace(/[^0-9A-Z]/g, '');

export const normalizarCodigoIngresado = (texto: string) => texto.trim().toUpperCase();

export interface CredencialesDeConsulta {
  /** Lo que escribió la persona (sin normalizar). */
  codigo?: unknown;
  clave?: unknown;
}

export type CredencialesInterpretadas =
  | { valida: true; codigo: string; clave: string }
  | { valida: false; codigo: string; clave: string };

export function interpretarCredenciales(c: CredencialesDeConsulta): CredencialesInterpretadas {
  const codigo = typeof c.codigo === 'string' ? normalizarCodigoIngresado(c.codigo) : '';
  const clave = typeof c.clave === 'string' ? normalizarClaveIngresada(c.clave) : '';
  if (FORMA_CODIGO.test(codigo) && FORMA_CLAVE.test(clave)) {
    return { valida: true, codigo, clave };
  }
  return { valida: false, codigo: CODIGO_DE_RELLENO, clave: CLAVE_DE_RELLENO };
}

/** El código solo se guarda como etiqueta de un evento si cumple la forma (research D7). */
export const cumpleFormaDeCodigo = (codigo: string) => FORMA_CODIGO.test(codigo);
