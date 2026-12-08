// T021 — Cifrador AES-256-GCM con el id del envío como AAD (research D13;
// data-model.md › envio.contenido_cifrado).
import { randomBytes } from 'node:crypto';
import { AesGcmCifrador } from '../../../src/modules/notificaciones/infrastructure/aes-gcm.cifrador.js';

const clave = randomBytes(32);
const ID_A = '0193a5c2-0000-7000-8000-00000000000a';
const ID_B = '0193a5c2-0000-7000-8000-00000000000b';
const contenido = Buffer.from('cargo con la clave 7K3Q-M9TX-2HDV');

describe('AesGcmCifrador', () => {
  test('cifra y descifra con el mismo id de envío como AAD', () => {
    const c = new AesGcmCifrador(clave);
    const cifrado = c.cifrar(contenido, ID_A);
    expect(cifrado.includes(contenido)).toBe(false);
    expect(c.descifrar(cifrado, ID_A).equals(contenido)).toBe(true);
  });

  test('descifrar con OTRO id falla: el contenido no se puede mover a otra fila', () => {
    const c = new AesGcmCifrador(clave);
    expect(() => c.descifrar(c.cifrar(contenido, ID_A), ID_B)).toThrow();
  });

  test('alterar un byte del texto cifrado o de la etiqueta falla', () => {
    const c = new AesGcmCifrador(clave);
    const cifrado = c.cifrar(contenido, ID_A);
    for (const posicion of [cifrado.length - 1, 12 /* primer byte de la etiqueta */]) {
      const alterado = Buffer.from(cifrado);
      alterado[posicion] = alterado[posicion]! ^ 0xff;
      expect(() => c.descifrar(alterado, ID_A)).toThrow();
    }
  });

  test('dos cifrados del mismo contenido usan IV distintos', () => {
    const c = new AesGcmCifrador(clave);
    const a = c.cifrar(contenido, ID_A);
    const b = c.cifrar(contenido, ID_A);
    expect(a.subarray(0, 12).equals(b.subarray(0, 12))).toBe(false);
  });

  test('otra llave no descifra', () => {
    const cifrado = new AesGcmCifrador(clave).cifrar(contenido, ID_A);
    expect(() => new AesGcmCifrador(randomBytes(32)).descifrar(cifrado, ID_A)).toThrow();
  });

  test('una llave que no tiene 32 bytes se rechaza al crear el cifrador', () => {
    expect(() => new AesGcmCifrador(randomBytes(16))).toThrow(/32 bytes/);
  });
});
