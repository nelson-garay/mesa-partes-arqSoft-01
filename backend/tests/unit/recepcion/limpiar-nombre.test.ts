// Nombre de archivo que se guarda y se muestra (data-model.md › documento): sin carpetas, sin
// caracteres de control y de 1 a 255 caracteres.
import { limpiarNombre } from '../../../src/modules/recepcion/application/subir-adjunto.use-case.js';

const car = (...codigos: number[]) => String.fromCharCode(...codigos);
const BARRA_INVERSA = car(92);

describe('limpiarNombre', () => {
  test('conserva un nombre normal', () => {
    expect(limpiarNombre('solicitud final.pdf')).toBe('solicitud final.pdf');
  });

  test('quita los caracteres de control (0 a 0x1f y 0x7f)', () => {
    expect(limpiarNombre(`a${car(0)}b${car(9)}c${car(10)}d${car(0x1f)}e${car(0x7f)}f.pdf`)).toBe(
      'abcdef.pdf',
    );
  });

  test('no quita los caracteres vecinos a los de control (espacio, ~ y 0x80)', () => {
    expect(limpiarNombre(`a b~${car(0x80)}.pdf`)).toBe(`a b~${car(0x80)}.pdf`);
  });

  test('corta por / y por la barra inversa y se queda con el último tramo', () => {
    expect(limpiarNombre('../../etc/pasaporte.pdf')).toBe('pasaporte.pdf');
    expect(limpiarNombre(['C:', 'Users', 'ana', 'carta.pdf'].join(BARRA_INVERSA))).toBe(
      'carta.pdf',
    );
  });

  test('recorta los espacios de los extremos', () => {
    expect(limpiarNombre('   carta.pdf  ')).toBe('carta.pdf');
  });

  test('queda "documento" si no queda nada', () => {
    expect(limpiarNombre('')).toBe('documento');
    expect(limpiarNombre(`${car(0, 1, 2)}   `)).toBe('documento');
    expect(limpiarNombre('carpeta/')).toBe('documento');
  });

  test('llega a 255 caracteres como máximo, conservando el final (la extensión)', () => {
    const largo = `${'a'.repeat(300)}.pdf`;
    const limpio = limpiarNombre(largo);
    expect(limpio).toHaveLength(255);
    expect(limpio.endsWith('.pdf')).toBe(true);
  });
});
