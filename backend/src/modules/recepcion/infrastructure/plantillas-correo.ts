/**
 * Plantillas de correo (research D7). Todo dato del administrado se escapa en el HTML. El asunto
 * del cargo contiene "Cargo de recepción" (e2e/soporte/correo.ts lo busca así). La plantilla del
 * código de verificación llega con la historia 1 (T070).
 */
import type { DatosCargo } from '../domain/generador-cargo.port.js';
import { lineasDelCargo } from './cargo-pdf.js';

export function escaparHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface ContenidoCorreoCargo {
  asunto: string;
  texto: string;
  html: string;
}

/** El correo del cargo: el mismo contenido del PDF, en texto y en HTML (FR-016, FR-023). */
export function mensajeCargo(
  datos: DatosCargo,
  opciones: { conPdf: boolean },
): ContenidoCorreoCargo {
  const lineas = lineasDelCargo(datos);
  const pie = opciones.conPdf
    ? 'Adjuntamos su cargo de recepción en PDF.'
    : 'Puede descargar el cargo en PDF en la mesa de partes virtual del instituto.';
  return {
    asunto: `Cargo de recepción ${datos.codigo} – ${datos.institucion}`,
    texto: [...lineas, '', pie].join('\n'),
    html:
      `<div style="font-family:Arial,sans-serif;font-size:14px">` +
      lineas.map((l) => `<p style="margin:4px 0">${escaparHtml(l)}</p>`).join('') +
      `<p style="margin-top:16px">${escaparHtml(pie)}</p></div>`,
  };
}
