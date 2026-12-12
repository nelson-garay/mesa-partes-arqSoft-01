/**
 * Argon2VerificadorClave (T061; research D4, ADR-016). La comparación la hace `argon2.verify`, que
 * usa la comparación de tiempo constante de la biblioteca de referencia: no se escribe una propia.
 * El hash simulado se calcula UNA vez al arrancar, con los mismos parámetros que el de Recepción, de
 * una clave aleatoria que se descarta: verificar contra él cuesta lo mismo que contra uno real.
 */
import { randomBytes } from 'node:crypto';
import { argon2id, hash, verify } from 'argon2';
import type { VerificadorClave } from '../domain/verificador-clave.port.js';

export interface ParametrosArgon2 {
  memoriaKib: number;
  iteraciones: number;
}

export class Argon2VerificadorClave implements VerificadorClave {
  private constructor(readonly hashSimulado: string) {}

  static async crear(parametros: ParametrosArgon2): Promise<Argon2VerificadorClave> {
    const simulado = await hash(randomBytes(16).toString('hex').toUpperCase(), {
      type: argon2id,
      memoryCost: parametros.memoriaKib,
      timeCost: parametros.iteraciones,
      parallelism: 1,
    });
    return new Argon2VerificadorClave(simulado);
  }

  async verificar(hashGuardado: string, clave: string): Promise<boolean> {
    try {
      return await verify(hashGuardado, clave);
    } catch {
      return false;
    }
  }
}
