/**
 * Cifrador AES-256-GCM (T041, research D13). Formato: IV (12 bytes) ‖ etiqueta (16) ‖ texto
 * cifrado. El id del envío es el AAD: el contenido de un envío no se descifra como si fuera de
 * otro (si alguien copia `contenido_cifrado` a otra fila, la etiqueta no valida).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Cifrador } from '../domain/cifrador.port.js';

const LARGO_IV = 12;
const LARGO_ETIQUETA = 16;

export class AesGcmCifrador implements Cifrador {
  constructor(private readonly clave: Buffer) {
    if (clave.length !== 32) {
      throw new Error('CLAVE_CIFRADO_NOTIFICACIONES debe tener 32 bytes (AES-256)');
    }
  }

  cifrar(datos: Buffer, aad: string): Buffer {
    const iv = randomBytes(LARGO_IV);
    const cifrador = createCipheriv('aes-256-gcm', this.clave, iv, {
      authTagLength: LARGO_ETIQUETA,
    });
    cifrador.setAAD(Buffer.from(aad, 'utf8'));
    const cifrado = Buffer.concat([cifrador.update(datos), cifrador.final()]);
    return Buffer.concat([iv, cifrador.getAuthTag(), cifrado]);
  }

  descifrar(datos: Buffer, aad: string): Buffer {
    if (datos.length < LARGO_IV + LARGO_ETIQUETA) throw new Error('Contenido cifrado incompleto');
    const iv = datos.subarray(0, LARGO_IV);
    const etiqueta = datos.subarray(LARGO_IV, LARGO_IV + LARGO_ETIQUETA);
    const descifrador = createDecipheriv('aes-256-gcm', this.clave, iv, {
      authTagLength: LARGO_ETIQUETA,
    });
    descifrador.setAAD(Buffer.from(aad, 'utf8'));
    descifrador.setAuthTag(etiqueta);
    return Buffer.concat([
      descifrador.update(datos.subarray(LARGO_IV + LARGO_ETIQUETA)),
      descifrador.final(),
    ]);
  }
}
