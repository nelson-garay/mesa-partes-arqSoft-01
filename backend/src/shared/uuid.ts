/**
 * UUID v7 (RFC 9562) generado en la aplicación. Recepción y Notificaciones necesitan el id ANTES
 * de insertar la fila: el del expediente y el de cada documento (que es también el nombre del
 * archivo, research D2) y el del envío (que es el AAD del cifrado, research D13).
 */
import { randomBytes } from 'node:crypto';

let ultimoMs = 0;
let secuencia = 0;

export function uuidv7(ahoraMs: number = Date.now()): string {
  // Dentro del mismo milisegundo, un contador en rand_a mantiene el orden (método 1 de RFC 9562).
  if (ahoraMs <= ultimoMs) {
    secuencia = (secuencia + 1) & 0xfff;
    if (secuencia === 0) ultimoMs += 1;
  } else {
    ultimoMs = ahoraMs;
    secuencia = randomBytes(2).readUInt16BE(0) & 0x7ff;
  }
  const bytes = randomBytes(16);
  bytes.writeUIntBE(ultimoMs, 0, 6);
  bytes[6] = 0x70 | (secuencia >> 8);
  bytes[7] = secuencia & 0xff;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const h = bytes.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
