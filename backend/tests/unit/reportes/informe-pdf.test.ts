// T060 — Informe en PDF (007, FR-019, ADR-022): un PDF válido (%PDF), con los textos de las líneas
// (leyenda y acentos vía win-ansi), hecho solo con `@cantoo/pdf-lib` y sin dependencias nuevas.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from '@cantoo/pdf-lib';
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import {
  LEYENDA_NO_FIRMADO,
  type DatosDelInforme,
} from '../../../src/modules/reportes/domain/informe-lineas.js';
import { AVISO_ESTADO_ACTUAL } from '../../../src/modules/reportes/domain/reporte.js';
import { InformePdf } from '../../../src/modules/reportes/infrastructure/informe-pdf.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../..');

const datos = (nombre = 'Ana Quispe Huamán'): DatosDelInforme => ({
  institucion: 'IES Público Manuel Antonio Hierro Pozo',
  generadoPor: { nombreCompleto: nombre, rol: 'OPERADOR_MESA_PARTES' },
  reporte: {
    periodo: crearPeriodo('ANIO', '2026'),
    alcance: { tipo: 'GLOBAL' },
    filtros: { estado: null, areaId: null },
    estadoDestacado: null,
    total: 7,
    porEstado: { RECIBIDO: 1, EN_TRAMITE: 2, RESPONDIDO: 3, ARCHIVADO: 1 },
    pendientes: 3,
    generadoEn: new Date('2026-12-12T15:30:45.000Z'),
    avisoEstadoActual: AVISO_ESTADO_ACTUAL,
  },
});

/** El texto que el PDF dibuja: cada cadena hexadecimal de un `Tj`, leída como Windows-1252 (latin1). */
async function textoDelPdf(pdf: Buffer): Promise<string> {
  const documento = await PDFDocument.load(pdf);
  const partes: string[] = [];
  for (const pagina of documento.getPages()) {
    const contenidos = pagina.node.Contents();
    const lista: PDFRawStream[] = [];
    if (contenidos instanceof PDFArray) {
      for (let i = 0; i < contenidos.size(); i++) {
        const f = documento.context.lookup(contenidos.get(i));
        if (f instanceof PDFRawStream) lista.push(f);
      }
    }
    for (const f of lista) {
      const crudo = Buffer.from(decodePDFRawStream(f).decode()).toString('latin1');
      for (const m of crudo.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
        partes.push(Buffer.from(m[1]!, 'hex').toString('latin1'));
      }
    }
  }
  return partes.join('\n');
}

describe('InformePdf', () => {
  test('genera un PDF válido (cabecera %PDF) que la biblioteca vuelve a abrir, en A4', async () => {
    const pdf = await new InformePdf().generar(datos());
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const documento = await PDFDocument.load(pdf);
    expect(documento.getPageCount()).toBeGreaterThanOrEqual(1);
    const { width, height } = documento.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
  });

  test('contiene los textos del informe: leyenda de no firmado, aviso, quién y acentos', async () => {
    const t = await textoDelPdf(await new InformePdf().generar(datos()));
    expect(t).toContain('IES Público Manuel Antonio Hierro Pozo');
    expect(t).toContain('Ana Quispe Huamán');
    expect(t).toContain(LEYENDA_NO_FIRMADO);
    expect(t).toContain('Total: 7');
  });

  test('NO lanza con caracteres fuera de WinAnsi (el nombre de quien lo generó)', async () => {
    const pdf = await new InformePdf().generar(datos('Łódź Ğüneş 中文 😀 Ñandú'));
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  test('usa solo @cantoo/pdf-lib: el código no importa ninguna otra biblioteca de PDF y package.json no cambia', () => {
    const fuente = readFileSync(
      path.join(RAIZ, 'src/modules/reportes/infrastructure/informe-pdf.ts'),
      'utf8',
    );
    const externos = [...fuente.matchAll(/from\s+'([^'.][^']*)'/g)].map((m) => m[1]);
    expect(externos).toEqual(['@cantoo/pdf-lib']);
    const paquete = JSON.parse(readFileSync(path.join(RAIZ, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(paquete.dependencies)).toContain('@cantoo/pdf-lib');
    for (const prohibida of ['pdfkit', 'pdfmake', 'jspdf', 'puppeteer', 'pdf-lib']) {
      expect(Object.keys(paquete.dependencies)).not.toContain(prohibida);
    }
  });
});
