/**
 * Cargo de recepción en PDF (T052; FR-016, FR-017, research D3). A4 con Helvetica. El contenido
 * sale de `lineasDelCargo` (probado aparte) y TODO texto pasa por `aWinAnsi` antes de dibujarse.
 * La clave solo aparece si quien pide el cargo la entrega; la reimpresión nunca la lleva.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';
import type { DatosCargo, GeneradorCargo } from '../domain/generador-cargo.port.js';
import { aWinAnsi } from './win-ansi.js';

const CLASES_DOCUMENTO: Record<string, string> = {
  OFICIO: 'Oficio',
  DOCUMENTO_EXTERNO: 'Documento externo',
  DENUNCIA: 'Denuncia',
  OTRO: 'Otro documento',
};
const CLASES_ADJUNTO: Record<string, string> = {
  SOLICITUD: 'Solicitud',
  DOCUMENTO: 'Documento',
  VOUCHER: 'Voucher de pago',
  DIGITALIZADO: 'Documento digitalizado',
};

const fechaHoraLima = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const fechaLima = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const dmy = (aaaaMmDd: string) =>
  `${aaaaMmDd.slice(8, 10)}/${aaaaMmDd.slice(5, 7)}/${aaaaMmDd.slice(0, 4)}`;
const costo = (c: string) => (Number(c) === 0 ? 'Gratuito' : `S/ ${Number(c).toFixed(2)}`);

/** Una línea del cargo: texto, y si es título o etiqueta en negrita. */
export interface LineaCargo {
  texto: string;
  estilo: 'titulo' | 'seccion' | 'normal' | 'destacado';
}

/** El contenido del cargo, en orden (sin dibujar). */
export function lineasDelCargoConEstilo(d: DatosCargo): LineaCargo[] {
  const l: LineaCargo[] = [];
  const agregar = (texto: string, estilo: LineaCargo['estilo'] = 'normal') =>
    l.push({ texto, estilo });
  agregar(d.institucion, 'titulo');
  agregar('Cargo de recepción', 'titulo');
  if (d.reimpresion) agregar(`Reimpresión del ${fechaLima.format(d.reimpresion)}`, 'destacado');
  agregar(`Código del expediente: ${d.codigo}`, 'destacado');
  agregar(`Fecha y hora de recepción: ${fechaHoraLima.format(d.recibidoEn).replace(',', '')}`);
  agregar(`Fecha de presentación: ${dmy(d.fechaPresentacion)}`);
  agregar(`Canal: ${d.canal === 'VIRTUAL' ? 'Virtual' : 'Presencial'}`);

  agregar('Trámite', 'seccion');
  if (d.tipoTramite) {
    agregar(
      `Tipo de trámite: ${d.tipoTramite.nombre} (condiciones, versión ${d.tipoTramite.numeroVersion})`,
    );
    agregar(`Costo: ${costo(d.tipoTramite.costo)}`);
    agregar(`Plazo: ${d.tipoTramite.plazoDiasHabiles} días hábiles`);
    if (d.tipoTramite.requisitos.length > 0) {
      agregar('Requisitos:');
      d.tipoTramite.requisitos.forEach((r) => agregar(`  • ${r}`));
    }
  } else if (d.fueraDelCatalogo) {
    agregar(
      `Documento fuera del catálogo: ${CLASES_DOCUMENTO[d.fueraDelCatalogo.clase] ?? d.fueraDelCatalogo.clase}`,
    );
    agregar(`Asunto: ${d.fueraDelCatalogo.asunto}`);
  }
  if (d.sinVoucher) agregar('Recibido sin voucher', 'destacado');

  agregar('Administrado', 'seccion');
  agregar(`Nombre: ${d.administrado.nombres} ${d.administrado.apellidos}`);
  agregar(`Documento: ${d.administrado.tipoDocumento} ${d.administrado.numeroDocumento}`);
  if (d.administrado.razonSocial) {
    agregar(
      `En representación de: ${d.administrado.razonSocial} (RUC ${d.administrado.ruc ?? ''})`,
    );
  }

  agregar('Documentos recibidos', 'seccion');
  d.documentos.forEach((doc, i) =>
    agregar(
      `${i + 1}. ${doc.nombre} · ${CLASES_ADJUNTO[doc.clase] ?? doc.clase} · huella ${doc.sha256Hex.slice(0, 12)}`,
    ),
  );

  if (d.claveConsulta && !d.reimpresion) {
    agregar('Clave de consulta', 'seccion');
    agregar(d.claveConsulta, 'destacado');
    agregar('Guarde esta clave: la necesitará, junto con el código, para consultar su expediente.');
    agregar('No se vuelve a mostrar ni se puede recuperar.');
  }
  return l;
}

export const lineasDelCargo = (d: DatosCargo): string[] =>
  lineasDelCargoConEstilo(d).map((x) => x.texto);

const A4: [number, number] = [595.28, 841.89];
const MARGEN = 56;

function partir(texto: string, fuente: PDFFont, tamano: number, ancho: number): string[] {
  const palabras = texto.split(' ');
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of palabras) {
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

export class CargoPdf implements GeneradorCargo {
  async generar(datos: DatosCargo): Promise<Buffer> {
    const documento = await PDFDocument.create();
    documento.setTitle(aWinAnsi(`Cargo de recepción ${datos.codigo}`));
    const normal = await documento.embedFont(StandardFonts.Helvetica);
    const negrita = await documento.embedFont(StandardFonts.HelveticaBold);
    let pagina: PDFPage = documento.addPage(A4);
    let y = A4[1] - MARGEN;
    const ancho = A4[0] - 2 * MARGEN;

    for (const linea of lineasDelCargoConEstilo(datos)) {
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
