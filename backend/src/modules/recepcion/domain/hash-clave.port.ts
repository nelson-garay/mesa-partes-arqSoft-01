/** Puerto HashClave (T048; FR-017, research D5): Argon2id de la clave de consulta. */
export interface HashClave {
  calcular(clave: string): Promise<string>;
  verificar(hash: string, clave: string): Promise<boolean>;
}
