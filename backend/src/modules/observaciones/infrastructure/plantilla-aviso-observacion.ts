/**
 * Plantilla `AVISO_OBSERVACION` (FR-011, FR-014, FR-036; ADR-029). Avisa que el expediente tiene una
 * observación y dónde consultarla. NO incluye el motivo, la clave de consulta ni el nombre del área o
 * del personal: el motivo ni siquiera entra a esta función. El código del expediente no es secreto y no
 * basta para consultar.
 */
export interface DatosAvisoObservacion {
  codigo: string;
  /** RESPUESTA_AVISO_URL: la misma página de consulta. */
  url: string;
  institucion: string;
}

export interface ContenidoAviso {
  asunto: string;
  texto: string;
  html: string;
}

const escaparHtml = (texto: string): string =>
  texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function mensajeAvisoObservacion(d: DatosAvisoObservacion): ContenidoAviso {
  const frase = `Su expediente ${d.codigo} tiene una observación.`;
  const consulta = `Consulte su trámite en ${d.url} con su código de expediente y su clave de consulta.`;
  return {
    asunto: `Su trámite ${d.codigo} tiene una observación – ${d.institucion}`,
    texto: [frase, consulta, '', d.institucion].join('\n'),
    html:
      `<div style="font-family:Arial,sans-serif;font-size:14px">` +
      `<p style="margin:4px 0">${escaparHtml(frase)}</p>` +
      `<p style="margin:4px 0">Consulte su trámite en <a href="${escaparHtml(d.url)}">${escaparHtml(d.url)}</a> ` +
      `con su código de expediente y su clave de consulta.</p>` +
      `<p style="margin-top:16px">${escaparHtml(d.institucion)}</p></div>`,
  };
}
