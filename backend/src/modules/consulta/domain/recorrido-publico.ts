/**
 * Recorrido del expediente en lenguaje del administrado (T053; research D6): una lista ordenada de
 * pasos con fecha, área y texto. No muestra motivos de devolución, indicaciones ni quién derivó:
 * esos datos ni siquiera llegan (el puerto no los trae).
 */
import type {
  HechosDeArchivo,
  HechosDeDerivacion,
  HechosDeRespuesta,
} from './seguimiento-publico.port.js';
import { MESA_DE_PARTES, OTRA_AREA, TEXTOS_DE_RECORRIDO as T } from './textos-publicos.js';

export interface PasoPublico {
  en: Date;
  area: string;
  texto: string;
}

/** Orden de los pasos con la misma fecha: ingreso, envío, recepción, devolución, respuesta, archivo. */
const ORDEN = {
  ingreso: 0,
  envio: 1,
  recepcion: 2,
  devolucion: 3,
  respuesta: 4,
  archivo: 5,
} as const;

export function armarRecorrido(h: {
  recibidoEn: Date;
  derivaciones: readonly HechosDeDerivacion[];
  respuestas: readonly HechosDeRespuesta[];
  archivo: HechosDeArchivo | null;
  nombres: ReadonlyMap<string, string>;
}): PasoPublico[] {
  const nombre = (id: string | null) =>
    id === null ? MESA_DE_PARTES : (h.nombres.get(id) ?? OTRA_AREA);
  const pasos: Array<PasoPublico & { orden: number }> = [
    { en: h.recibidoEn, area: MESA_DE_PARTES, texto: T.ingreso, orden: ORDEN.ingreso },
  ];

  for (const d of h.derivaciones) {
    const area = nombre(d.areaDestinoId);
    if (d.esDevolucion) {
      pasos.push({ en: d.creadaEn, area, texto: T.devuelto(area), orden: ORDEN.devolucion });
    } else {
      pasos.push({
        en: d.creadaEn,
        area,
        texto: d.finalidad === 'CONOCIMIENTO' ? T.enviadoParaConocimiento(area) : T.enviado(area),
        orden: ORDEN.envio,
      });
    }
    if (d.recibidaEn) {
      pasos.push({ en: d.recibidaEn, area, texto: T.recibido(area), orden: ORDEN.recepcion });
    }
  }
  for (const r of h.respuestas) {
    pasos.push({
      en: r.registradaEn,
      area: r.areaNombre,
      texto: T.respondido,
      orden: ORDEN.respuesta,
    });
  }
  if (h.archivo) {
    pasos.push({
      en: h.archivo.archivadoEn,
      area: nombre(h.archivo.areaId),
      texto: T.archivado,
      orden: ORDEN.archivo,
    });
  }

  // Array.prototype.sort es estable: con todo igual se conserva el orden de llegada.
  return pasos
    .sort((a, b) => a.en.getTime() - b.en.getTime() || a.orden - b.orden)
    .map(({ en, area, texto }) => ({ en, area, texto }));
}
