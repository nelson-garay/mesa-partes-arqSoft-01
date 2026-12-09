/** Etiqueta de la finalidad de una derivación (T104; FR-007, FR-009): atención o conocimiento. */
import type { Finalidad } from '../api/derivacion';
import { NOMBRES_DE_FINALIDAD } from '../etiquetas-derivacion';

export default function EtiquetaFinalidad({ finalidad }: { finalidad: Finalidad }) {
  return (
    <span className={`etiqueta etiqueta-${finalidad.toLowerCase()}`}>
      {NOMBRES_DE_FINALIDAD[finalidad]}
    </span>
  );
}
