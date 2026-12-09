/** Textos de la derivación. [PENDIENTE]: los nombres los confirma el instituto (003, spec). */
import { ErrorApi } from './api/cliente';
import type { EstadoDerivacion, Finalidad } from './api/derivacion';

export const NOMBRES_DE_FINALIDAD: Record<Finalidad, string> = {
  ATENCION: 'Para atención',
  CONOCIMIENTO: 'Para conocimiento',
};

/** research D11: nombres propuestos, pendientes de validación. */
export const NOMBRES_DE_ESTADO: Record<EstadoDerivacion, string> = {
  PENDIENTE_RECEPCION: 'Pendiente de recepción',
  RECIBIDA: 'Recibida',
  DEVUELTA: 'Devuelta',
  DERIVADA: 'Derivada',
};

/** El 409 de una derivación sobre la que otra persona ya actuó (research D2), o null. */
export function textoCambioDeEstado(error: unknown): string | null {
  if (!(error instanceof ErrorApi) || error.problema.codigo !== 'DERIVACION_CAMBIO_ESTADO') {
    return null;
  }
  const estado = error.problema.estadoActual as EstadoDerivacion | undefined;
  const ahora = estado && estado in NOMBRES_DE_ESTADO ? NOMBRES_DE_ESTADO[estado] : null;
  return `Otra persona ya actuó sobre esta derivación.${ahora ? ` Ahora está: ${ahora}.` : ''}`;
}
