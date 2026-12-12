/**
 * Estado y área actual del expediente para el administrado (T053; research D6, FR-013). No se guarda
 * ningún estado: se calcula al consultar, con la precedencia ARCHIVADO > RESPONDIDO > EN_TRAMITE >
 * RECIBIDO. «Respondido» se deriva de las respuestas porque responder no cierra la derivación.
 */
import type {
  HechosDeArchivo,
  HechosDeDerivacion,
  HechosDeRespuesta,
} from './seguimiento-publico.port.js';
import type { EstadoPublico } from './textos-publicos.js';

export function calcularEstado(h: {
  derivaciones: readonly HechosDeDerivacion[];
  respuestas: readonly HechosDeRespuesta[];
  archivo: HechosDeArchivo | null;
}): EstadoPublico {
  if (h.archivo) return 'ARCHIVADO';
  if (h.respuestas.length > 0) return 'RESPONDIDO';
  if (h.derivaciones.length > 0) return 'EN_TRAMITE';
  return 'RECIBIDO';
}

/**
 * El área donde está el expediente: la de una derivación de atención vigente; si no hay, la de la
 * derivación vigente más reciente; si no hay ninguna, Mesa de Partes (`null`). Con empate exacto
 * gana el id de área menor, para que el resultado no dependa del orden de lectura.
 */
export function areaActualId(derivaciones: readonly HechosDeDerivacion[]): string | null {
  const vigentes = derivaciones.filter((d) => d.vigente);
  const masReciente = (lista: readonly HechosDeDerivacion[]) =>
    [...lista].sort(
      (a, b) =>
        b.creadaEn.getTime() - a.creadaEn.getTime() ||
        a.areaDestinoId.localeCompare(b.areaDestinoId),
    )[0];
  const elegida =
    masReciente(vigentes.filter((d) => d.finalidad === 'ATENCION')) ?? masReciente(vigentes);
  return elegida?.areaDestinoId ?? null;
}
