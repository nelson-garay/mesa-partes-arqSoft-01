/** Puerto Cifrador (research D13): AES-256-GCM con el id del envío como dato autenticado (AAD). */
export interface Cifrador {
  cifrar(datos: Buffer, aad: string): Buffer;
  /** Lanza si el AAD, la llave o los datos no corresponden. */
  descifrar(datos: Buffer, aad: string): Buffer;
}
