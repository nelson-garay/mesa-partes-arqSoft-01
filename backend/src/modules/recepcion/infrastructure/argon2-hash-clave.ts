/**
 * Argon2HashClave (T050; FR-017, research D5): solo se guarda el hash Argon2id de la clave de
 * consulta, con los parámetros de las contraseñas (research D1 de 001). Se compara sin guiones ni
 * mayúsculas.
 */
import { argon2id, hash, verify } from 'argon2';
import { normalizarClave } from '../domain/clave-consulta.js';
import type { HashClave } from '../domain/hash-clave.port.js';

export class Argon2HashClave implements HashClave {
  constructor(private readonly parametros: { memoriaKib: number; iteraciones: number }) {}

  calcular(clave: string): Promise<string> {
    return hash(normalizarClave(clave), {
      type: argon2id,
      memoryCost: this.parametros.memoriaKib,
      timeCost: this.parametros.iteraciones,
      parallelism: 1,
    });
  }

  async verificar(hashGuardado: string, clave: string): Promise<boolean> {
    try {
      return await verify(hashGuardado, normalizarClave(clave));
    } catch {
      return false;
    }
  }
}
