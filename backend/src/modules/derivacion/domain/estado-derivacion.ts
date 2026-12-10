/**
 * Estado de una derivación (T018; data-model.md › derivacion.estado). Los nombres son una propuesta,
 * [PENDIENTE] de validación por el instituto (research D11).
 */
export const ESTADOS_DERIVACION = [
  'PENDIENTE_RECEPCION',
  'RECIBIDA',
  'DEVUELTA',
  'DERIVADA',
] as const;
export type EstadoDerivacion = (typeof ESTADOS_DERIVACION)[number];

/** Vigente: el área todavía tiene el expediente (FR-026). DEVUELTA y DERIVADA la cierran. */
export function esVigente(estado: EstadoDerivacion): boolean {
  return estado === 'PENDIENTE_RECEPCION' || estado === 'RECIBIDA';
}
