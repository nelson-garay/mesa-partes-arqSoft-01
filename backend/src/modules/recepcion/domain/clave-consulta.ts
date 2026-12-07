/**
 * Clave de consulta (T048; FR-017, research D5): 12 caracteres al azar de Crockford Base32 (sin
 * I, L, O ni U), en tres grupos. Unos 60 bits de entropía. Nunca se guarda legible.
 */
import { randomInt } from 'node:crypto';

export const ALFABETO_CLAVE = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function generarClaveConsulta(aleatorio: (maximo: number) => number = randomInt): string {
  const caracteres = Array.from(
    { length: 12 },
    () => ALFABETO_CLAVE[aleatorio(ALFABETO_CLAVE.length)],
  );
  return [0, 4, 8].map((i) => caracteres.slice(i, i + 4).join('')).join('-');
}

/** Para comparar: sin guiones ni espacios y en mayúsculas. */
export function normalizarClave(texto: string): string {
  return texto.toUpperCase().replace(/[^0-9A-Z]/g, '');
}
