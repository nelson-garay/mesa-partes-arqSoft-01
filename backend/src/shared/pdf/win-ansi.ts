/**
 * Normalización a WinAnsi (T052, research D3). Las fuentes estándar del PDF (Helvetica) solo
 * codifican Windows-1252; con otro carácter, drawText lanza. Todo texto del cargo pasa por aquí:
 *   1. NFC; 2. lo representable queda igual; 3. a lo demás se le quitan las marcas diacríticas;
 *   4. una tabla corta para letras sin descomposición; 5. lo que quede, "?" (uno por carácter).
 * Los controles y saltos de línea se vuelven espacios. El dato guardado en la base no cambia.
 */

/** Caracteres de Windows-1252 en 0x80–0x9F (el resto de Latin-1 imprimible coincide con Unicode). */
const CP1252_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

const TABLA: Record<string, string> = {
  Ł: 'L',
  ł: 'l',
  Đ: 'D',
  đ: 'd',
  Ħ: 'H',
  ħ: 'h',
  ı: 'i',
  ŀ: 'l',
  Ŀ: 'L',
  ſ: 's',
  Ŧ: 'T',
  ŧ: 't',
};

export function esWinAnsi(caracter: string): boolean {
  const cp = caracter.codePointAt(0)!;
  return (
    (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || CP1252_EXTRA.includes(caracter)
  );
}

export function aWinAnsi(texto: string): string {
  let resultado = '';
  for (const caracter of texto.normalize('NFC')) {
    const cp = caracter.codePointAt(0)!;
    if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0 && !CP1252_EXTRA.includes(caracter))) {
      resultado += ' ';
    } else if (esWinAnsi(caracter)) {
      resultado += caracter;
    } else {
      const base = caracter.normalize('NFD').replace(/\p{M}/gu, '');
      if (base.length > 0 && [...base].every(esWinAnsi)) resultado += base;
      else resultado += TABLA[caracter] ?? '?';
    }
  }
  return resultado;
}
