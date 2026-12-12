/**
 * HMAC-SHA256 de lo que se cuenta o se audita (research D3 y D7): el origen y el código nunca se
 * guardan en claro. El prefijo de contexto evita reutilizar la misma función para otro fin.
 */
import { createHmac } from 'node:crypto';

export function crearHuella(secreto: Buffer) {
  return (contexto: 'consulta-origen' | 'consulta-codigo', texto: string): Buffer =>
    createHmac('sha256', secreto).update(`${contexto}:${texto}`).digest();
}
