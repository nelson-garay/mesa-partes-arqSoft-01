/**
 * Plantillas de correo (research D7). Todo dato del administrado se escapa en el HTML. El asunto
 * del cargo contiene "Cargo de recepción" y el del código, "código de verificación"
 * (e2e/soporte/correo.ts los busca así).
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

export interface DatosCorreoCodigo {
  codigo: string;
  /** Minutos de vigencia del código. */
  minutos: number;
  institucion: string;
}

/** El correo del código de verificación (FR-004, research D6). */
export function mensajeCodigo(datos: DatosCorreoCodigo): ContenidoCorreoCargo {
  const lineas = [
    `Su código de verificación es: ${datos.codigo}`,
    `Vale por ${datos.minutos} minutos y se usa una sola vez.`,
    'Si usted no lo pidió, ignore este mensaje: nadie podrá presentar un trámite con su correo sin este código.',
  ];
  return {
    asunto: `Su código de verificación – ${datos.institucion}`,
    texto: lineas.join(String.fromCharCode(10)),
    html:
      `<div style="font-family:Arial,sans-serif;font-size:14px">` +
      `<p style="margin:4px 0">Su código de verificación es:</p>` +
      `<p style="font-size:28px;letter-spacing:6px;font-weight:bold;margin:8px 0">${escaparHtml(datos.codigo)}</p>` +
      lineas
        .slice(1)
        .map((l) => `<p style="margin:4px 0">${escaparHtml(l)}</p>`)
        .join('') +
      `</div>`,
  };
}
