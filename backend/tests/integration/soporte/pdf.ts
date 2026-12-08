// Texto de un PDF generado por pdf-lib con fuentes estándar (WinAnsi): se inflan los flujos y se
// leen los operandos de Tj, sean cadenas entre paréntesis o hexadecimales.
import { inflateSync } from 'node:zlib';

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t' };

function descifrar(operando: string): string {
  if (operando.startsWith('<')) {
    return Buffer.from(operando.slice(1, -1).replace(/\s+/g, ''), 'hex').toString('latin1');
  }
  return operando
    .slice(1, -1)
    .replace(/\\([0-7]{1,3})/g, (_m, o: string) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\(.)/g, (_m, c: string) => ESCAPES[c] ?? c);
}

/** Una línea por cada operador de texto, en el orden en que se dibujan. */
export function textoDelPdf(pdf: Buffer): string {
  const bruto = pdf.toString('latin1');
  const lineas: string[] = [];
  for (const m of bruto.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let contenido: string;
    try {
      contenido = inflateSync(Buffer.from(m[1]!, 'latin1')).toString('latin1');
    } catch {
      contenido = m[1]!;
    }
    for (const t of contenido.matchAll(/(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)\s*Tj/g)) {
      lineas.push(descifrar(t[1]!));
    }
  }
  return lineas.join('\n');
}
