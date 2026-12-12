/**
 * Plantilla `AVISO_RESPUESTA` (T028; FR-006, research D12). Avisa que hay una respuesta y dónde
 * consultarla. NO incluye el texto de la respuesta, los documentos ni la clave de consulta: el
 * código del expediente no es secreto y no basta para consultar.
 */
export interface DatosAvisoRespuesta {
  codigo: string;
  /** RESPUESTA_AVISO_URL. */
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

export function mensajeAvisoRespuesta(d: DatosAvisoRespuesta): ContenidoAviso {
  const frase = `Hay una respuesta a su expediente ${d.codigo}.`;
  const consulta = `Consúltela en ${d.url} con su código de expediente y su clave de consulta.`;
  return {
    asunto: `Respuesta a su expediente ${d.codigo} – ${d.institucion}`,
    texto: [frase, consulta, '', d.institucion].join('\n'),
    html:
      `<div style="font-family:Arial,sans-serif;font-size:14px">` +
      `<p style="margin:4px 0">${escaparHtml(frase)}</p>` +
      `<p style="margin:4px 0">Consúltela en <a href="${escaparHtml(d.url)}">${escaparHtml(d.url)}</a> ` +
      `con su código de expediente y su clave de consulta.</p>` +
      `<p style="margin-top:16px">${escaparHtml(d.institucion)}</p></div>`,
  };
}
