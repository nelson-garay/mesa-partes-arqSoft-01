// T031 — Texto del cargo normalizado a WinAnsi (research D3).
import { aWinAnsi } from '../../../src/modules/recepcion/infrastructure/win-ansi.js';

describe('aWinAnsi', () => {
  test('"Łódź Ğüneş 中文 😀 Ñandú" → "Lódz Günes ?? ? Ñandú"', () => {
    expect(aWinAnsi('Łódź Ğüneş 中文 😀 Ñandú')).toBe('Lódz Günes ?? ? Ñandú');
  });

  test('conserva los caracteres WinAnsi del español y los signos', () => {
    const texto = 'Áéíóú ÁÉÍÓÚ ñÑ üÜ ¿Qué? ¡Sí! 25° — “comillas” • €';
    expect(aWinAnsi(texto)).toBe(texto);
  });

  test('normaliza a NFC: una tilde combinada queda como un solo carácter', () => {
    expect(aWinAnsi('Jose\u0301')).toBe('José');
  });

  test('tabla para letras sin descomposición', () => {
    expect(aWinAnsi('Łł Đđ')).toBe('Ll Dd');
  });

  test('controles y saltos de línea se vuelven espacios', () => {
    expect(aWinAnsi('uno\ndos\tTres')).toBe('uno dos Tres');
  });
});
