/** Puerto HashContrasena (T040, research D1): Argon2id en infraestructura; falso en las pruebas. */
export interface HashContrasena {
  calcular(contrasena: string): Promise<string>;
  /** `false` también si el hash no es válido; nunca lanza por una contraseña equivocada. */
  verificar(hash: string, contrasena: string): Promise<boolean>;
  /** `true` si el hash se calculó con otros parámetros y debe recalcularse al iniciar sesión. */
  necesitaRecalculo(hash: string): boolean;
}
