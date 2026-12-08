// Archivos de prueba para las end-to-end, sin dependencias: PDF mínimo (objetos 1 a 3 con su
// tabla xref), el mismo con JavaScript y un ejecutable de Windows con nombre .pdf.
// Mismo armado que backend/tests/fixtures/archivos/fabrica.ts (pdfCrudo).
function pdfCrudo(catalogoExtra = ''): Buffer {
  const cuerpos = [
    `<< /Type /Catalog /Pages 2 0 R ${catalogoExtra} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>',
  ];
  const partes: Buffer[] = [Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const desplazamientos: number[] = [];
  let posicion = partes[0]!.length;
  cuerpos.forEach((cuerpo, i) => {
    desplazamientos.push(posicion);
    const objeto = Buffer.from(`${i + 1} 0 obj\n${cuerpo}\nendobj\n`, 'latin1');
    partes.push(objeto);
    posicion += objeto.length;
  });
  const xref = [
    'xref',
    `0 ${cuerpos.length + 1}`,
    '0000000000 65535 f ',
    ...desplazamientos.map((d) => `${String(d).padStart(10, '0')} 00000 n `),
  ].join('\n');
  partes.push(
    Buffer.from(
      `${xref}\ntrailer\n<< /Size ${cuerpos.length + 1} /Root 1 0 R >>\nstartxref\n${posicion}\n%%EOF\n`,
      'latin1',
    ),
  );
  return Buffer.concat(partes);
}

/**
 * `variante` cambia los bytes (y la huella): el sistema descarta los archivos repetidos, así que un
 * voucher con el mismo contenido que la solicitud no cuenta como voucher.
 */
export const pdfValido = (variante = ''): Buffer =>
  pdfCrudo(variante ? `/Variante (${variante})` : '');

export const pdfConJavaScript = (): Buffer =>
  pdfCrudo('/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >>');

export function ejecutableRenombrado(): Buffer {
  const cabecera = Buffer.alloc(512, 0);
  cabecera.write('MZ', 0, 'latin1');
  cabecera.writeUInt32LE(0x80, 0x3c);
  cabecera.write('PE\0\0', 0x80, 'latin1');
  return cabecera;
}

export const comoArchivo = (nombre: string, buffer: Buffer, mimeType = 'application/pdf') => ({
  name: nombre,
  mimeType,
  buffer,
});
