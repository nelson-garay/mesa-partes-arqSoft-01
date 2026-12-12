/** Puerto VerificadorClave del consumidor (T055; research D4): Argon2id con hash simulado. */
export interface VerificadorClave {
  /** Hash de una clave descartada, calculado al arrancar con los mismos parámetros que el real. */
  readonly hashSimulado: string;
  /** Compara en tiempo constante (la comparación de la biblioteca de referencia de Argon2). */
  verificar(hash: string, clave: string): Promise<boolean>;
}
