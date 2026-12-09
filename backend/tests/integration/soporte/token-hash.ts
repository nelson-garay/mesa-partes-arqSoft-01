import { createHash, randomUUID } from 'node:crypto';

/** Un `token_hash` de 32 bytes distinto en cada llamada (UNIQUE `verificacion_token_unico`). */
export function tokenHashUnico(): Buffer {
  return createHash('sha256').update(randomUUID()).digest();
}
