/**
 * Argon2HashContrasena (T042, research D1): Argon2id con sal aleatoria en formato PHC.
 * Parámetros de `config` (ARGON2_MEMORIA_KIB, ARGON2_ITERACIONES) y paralelismo 1. La contraseña
 * se normaliza a NFKC antes de calcular o verificar, igual que en la política (FR-033).
 */
import { argon2id, hash, needsRehash, verify } from 'argon2';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import { normalizarContrasena } from '../domain/politica-contrasena.js';

export interface ParametrosArgon2 {
  memoriaKib: number;
  iteraciones: number;
}

export class Argon2HashContrasena implements HashContrasena {
  constructor(private readonly parametros: ParametrosArgon2) {}

  private get opciones() {
    return {
      memoryCost: this.parametros.memoriaKib,
      timeCost: this.parametros.iteraciones,
      parallelism: 1,
    };
  }

  calcular(contrasena: string): Promise<string> {
    return hash(normalizarContrasena(contrasena), { ...this.opciones, type: argon2id });
  }

  async verificar(hashGuardado: string, contrasena: string): Promise<boolean> {
    try {
      return await verify(hashGuardado, normalizarContrasena(contrasena));
    } catch {
      return false;
    }
  }

  necesitaRecalculo(hashGuardado: string): boolean {
    return needsRehash(hashGuardado, this.opciones);
  }
}
