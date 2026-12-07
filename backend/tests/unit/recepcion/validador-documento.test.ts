// T032 — Validador de documentos contra la fábrica de T011 (research D1, FR-007).
import { createHash } from 'node:crypto';
import { ValidadorDocumentoArchivos } from '../../../src/modules/recepcion/infrastructure/validador-documento.js';
import * as f from '../../fixtures/archivos/fabrica.js';

const MB = 1024 * 1024;
const validador = new ValidadorDocumentoArchivos({
  maximoBytes: 10 * MB,
  zipDescomprimidoMaximoBytes: 50 * MB,
  zipArchivosMaximo: 50,
});
const motivo = async (contenido: Buffer) => {
  const r = await validador.validar(contenido);
  return r.aceptado ? 'ACEPTADO' : r.motivo;
};

describe('aceptados', () => {
  test('PDF válido: tipo real y SHA-256', async () => {
    const pdf = await f.pdfValido();
    const r = await validador.validar(pdf);
    expect(r).toEqual({
      aceptado: true,
      tipoMime: 'application/pdf',
      tamanoBytes: pdf.length,
      sha256: createHash('sha256').update(pdf).digest(),
    });
  });

  test('PDF con formulario sin JavaScript', async () => {
    expect(await motivo(await f.pdfConFormulario())).toBe('ACEPTADO');
  });

  test('ZIP válido con dos PDF (no se extrae al disco)', async () => {
    const r = await validador.validar(await f.zipValido());
    expect(r).toMatchObject({ aceptado: true, tipoMime: 'application/zip' });
  });
});

describe('rechazados', () => {
  test.each([
    ['ejecutable renombrado', () => f.ejecutableRenombrado(), 'TIPO_NO_PERMITIDO'],
    ['texto plano', () => Buffer.from('hola, no soy un PDF'), 'TIPO_NO_PERMITIDO'],
    ['PDF dañado', () => f.pdfDanado(), 'PDF_ILEGIBLE'],
    ['PDF con /Encrypt', () => f.pdfCifrado(), 'PDF_PROTEGIDO'],
    ['PDF con /JS', () => f.pdfConJavaScript(), 'PDF_CONTENIDO_ACTIVO'],
    ['PDF con /J#61vaScript y /J#53', () => f.pdfConJavaScriptEscapado(), 'PDF_CONTENIDO_ACTIVO'],
    ['PDF con /Launch', () => f.pdfConLaunch(), 'PDF_CONTENIDO_ACTIVO'],
    ['PDF con archivo incrustado', () => f.pdfConArchivoIncrustado(), 'PDF_CONTENIDO_ACTIVO'],
    [
      'PDF con JavaScript en un object stream',
      () => f.pdfConJavaScriptEnObjectStream(),
      'PDF_CONTENIDO_ACTIVO',
    ],
    ['ZIP cifrado', () => f.zipCifrado(), 'ZIP_CIFRADO'],
    ['ZIP con un ZIP dentro', () => f.zipAnidado(), 'ZIP_ANIDADO'],
    ['ZIP con un .txt', () => f.zipConTexto(), 'ZIP_CONTENIDO_NO_PERMITIDO'],
    ['ZIP con 51 entradas', () => f.zipConEntradas(51), 'ZIP_DEMASIADO_GRANDE'],
    ['ZIP dañado', async () => (await f.zipValido()).subarray(0, 200), 'ZIP_DANADO'],
  ])('%s → %s', async (_nombre, crear, esperado) => {
    expect(await motivo(await crear())).toBe(esperado);
  });

  test('ZIP con un PDF con JavaScript → PDF_CONTENIDO_ACTIVO nombrando la entrada', async () => {
    const r = await validador.validar(await f.zipConPdfConJavaScript());
    expect(r).toEqual({
      aceptado: false,
      motivo: 'PDF_CONTENIDO_ACTIVO',
      entrada: 'anexo-con-js.pdf',
    });
  });

  test('más grande que el máximo por archivo → ARCHIVO_MUY_GRANDE', async () => {
    expect(await motivo(await f.pdfDeTamano(11))).toBe('ARCHIVO_MUY_GRANDE');
  });

  test.each([
    ['tamaños reales', () => f.zipBomba()],
    ['tamaños FALSOS en la cabecera', () => f.zipBombaConTamanosFalsos()],
  ])(
    'zip bomb con %s → ZIP_DEMASIADO_GRANDE sin leer más de 60 MB',
    async (_n, crear) => {
      const r = await validador.validar(await crear());
      expect(r).toMatchObject({ aceptado: false, motivo: 'ZIP_DEMASIADO_GRANDE' });
      expect(r.aceptado ? 0 : (r.bytesDescomprimidosLeidos ?? 0)).toBeLessThanOrEqual(60 * MB);
    },
    60_000,
  );

  test('una excepción inesperada de la biblioteca es PDF_ILEGIBLE, nunca un error sin capturar', async () => {
    // Cabecera de PDF y basura binaria: la biblioteca puede lanzar cualquier cosa.
    const basura = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(4096, 0xff)]);
    expect(await motivo(basura)).toBe('PDF_ILEGIBLE');
  });
});
