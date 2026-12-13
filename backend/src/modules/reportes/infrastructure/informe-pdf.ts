/**
 * Informe de reportes en PDF (T061; FR-019, ADR-022). A4 con Helvetica, solo con `@cantoo/pdf-lib` (sin
 * dependencias nuevas). El contenido sale de `lineasDelInforme` (probado aparte) y TODO texto pasa por
 * `aWinAnsi` antes de dibujarse. Patrón de `recepcion/infrastructure/cargo-pdf.ts`.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';
import { aWinAnsi } from '../../../shared/pdf/win-ansi.js';
import { lineasDelInforme, type DatosDelInforme } from '../domain/informe-lineas.js';
import type { GeneradorInformeReporte } from '../domain/puertos.js';

const A4: [number, number] = [595.28, 841.89];
const MARGEN = 56;

function partir(texto: string, fuente: PDFFont, tamano: number, ancho: number): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of texto.split(' ')) {
    const prueba = actual === '' ? palabra : `${actual} ${palabra}`;
    if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho || actual === '') actual = prueba;
    else {
      lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual !== '') lineas.push(actual);
  return lineas;
}

export class InformePdf implements GeneradorInformeReporte {
  async generar(datos: DatosDelInforme): Promise<Buffer> {
    const documento = await PDFDocument.create();
    documento.setTitle(
      aWinAnsi(
        `Informe de expedientes ${datos.reporte.periodo.tipo} ${datos.reporte.periodo.valor}`,
      ),
    );
    const normal = await documento.embedFont(StandardFonts.Helvetica);
    const negrita = await documento.embedFont(StandardFonts.HelveticaBold);
    let pagina: PDFPage = documento.addPage(A4);
    let y = A4[1] - MARGEN;
    const ancho = A4[0] - 2 * MARGEN;

    for (const linea of lineasDelInforme(datos)) {
      const fuente = linea.estilo === 'normal' ? normal : negrita;
      const tamano = linea.estilo === 'titulo' ? 14 : linea.estilo === 'seccion' ? 12 : 10;
      if (linea.estilo === 'seccion') y -= 8;
      for (const parte of partir(aWinAnsi(linea.texto), fuente, tamano, ancho)) {
        if (y < MARGEN + tamano) {
          pagina = documento.addPage(A4);
          y = A4[1] - MARGEN;
        }
        pagina.drawText(parte, { x: MARGEN, y, size: tamano, font: fuente, color: rgb(0, 0, 0) });
        y -= tamano + 5;
      }
    }
    return Buffer.from(await documento.save());
  }
}
