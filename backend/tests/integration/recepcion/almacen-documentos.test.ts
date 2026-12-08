// T033 — Almacén de documentos en el volumen (research D2, ADR-012; data-model.md › documento.ruta,
// documento.sha256): enlace sin sobrescribir, solo lectura, huella y verificación antes de servir.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile, chmod } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { VolumenAlmacenDocumentos } from '../../../src/modules/recepcion/infrastructure/volumen-almacen-documentos.js';

let raiz: string;
let almacen: VolumenAlmacenDocumentos;
const ID_TEMP = '0193a5c2-0000-7000-8000-0000000000a1';
const ID_DOC = '0193a5c2-0000-7000-8000-0000000000d1';
const RUTA = `documentos/2026/12/${ID_DOC}`;
const CONTENIDO = Buffer.from('%PDF-1.7 documento de prueba');
const sha = (b: Buffer) => createHash('sha256').update(b).digest();

beforeEach(async () => {
  raiz = await mkdtemp(path.join(os.tmpdir(), 'almacen-'));
  almacen = new VolumenAlmacenDocumentos(raiz);
  await almacen.prepararDirectorios();
  await writeFile(almacen.rutaTemporal(ID_TEMP), CONTENIDO);
});
afterEach(async () => {
  // Los documentos quedan de solo lectura: se devuelve el permiso para poder borrar.
  for (const p of [almacen.rutaTemporal(ID_TEMP), path.join(raiz, RUTA)]) {
    if (existsSync(p)) await chmod(p, 0o644);
  }
  await rm(raiz, { recursive: true, force: true });
});

test('enlazar pasa el temporal a documentos/AAAA/MM/<id> de solo lectura', async () => {
  await almacen.enlazar(ID_TEMP, RUTA);
  const destino = path.join(raiz, RUTA);
  expect((await readFile(destino)).equals(CONTENIDO)).toBe(true);
  // Sin permiso de escritura para nadie (0440 en Linux; solo lectura en Windows).
  expect((await stat(destino)).mode & 0o222).toBe(0);
});

test('un segundo enlace al mismo destino FALLA y el original no cambia (nunca sobrescribir)', async () => {
  await almacen.enlazar(ID_TEMP, RUTA);
  const otro = '0193a5c2-0000-7000-8000-0000000000a2';
  await writeFile(almacen.rutaTemporal(otro), Buffer.from('otro contenido'));
  await expect(almacen.enlazar(otro, RUTA)).rejects.toMatchObject({ code: 'EEXIST' });
  expect((await readFile(path.join(raiz, RUTA))).equals(CONTENIDO)).toBe(true);
});

test('quitarEnlace borra un enlace recién creado (reversión) y el temporal sigue', async () => {
  await almacen.enlazar(ID_TEMP, RUTA);
  await almacen.quitarEnlace(RUTA);
  expect(existsSync(path.join(raiz, RUTA))).toBe(false);
  expect(existsSync(almacen.rutaTemporal(ID_TEMP))).toBe(true);
});

test('confirmar borra el temporal y deja el documento de solo lectura', async () => {
  await almacen.enlazar(ID_TEMP, RUTA);
  await almacen.confirmar(ID_TEMP, RUTA);
  expect(existsSync(almacen.rutaTemporal(ID_TEMP))).toBe(false);
  expect((await stat(path.join(raiz, RUTA))).mode & 0o222).toBe(0);
});

test('huellaDe calcula el SHA-256 del archivo completo', async () => {
  await almacen.enlazar(ID_TEMP, RUTA);
  expect((await almacen.huellaDe(RUTA)).equals(sha(CONTENIDO))).toBe(true);
});

test('leerVerificado devuelve los bytes solo si coinciden con la huella', async () => {
  await almacen.enlazar(ID_TEMP, RUTA);
  expect((await almacen.leerVerificado(RUTA, sha(CONTENIDO))).equals(CONTENIDO)).toBe(true);
  await expect(almacen.leerVerificado(RUTA, Buffer.alloc(32))).rejects.toMatchObject({
    codigo: 'DOCUMENTO_ALTERADO',
  });
  await expect(
    almacen.leerVerificado(
      `documentos/2026/12/${'0193a5c2-0000-7000-8000-0000000000ee'}`,
      sha(CONTENIDO),
    ),
  ).rejects.toMatchObject({ codigo: 'DOCUMENTO_ALTERADO' });
});

test('rechaza rutas fuera de documentos/ (nunca una ruta elegida por el cliente)', async () => {
  await expect(almacen.enlazar(ID_TEMP, '../fuera')).rejects.toThrow(/ruta/);
  await expect(almacen.leerVerificado('../../etc/passwd', Buffer.alloc(32))).rejects.toThrow(
    /ruta/,
  );
});
