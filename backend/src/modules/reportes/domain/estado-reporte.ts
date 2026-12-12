/**
 * Estado del expediente para el reporte (T009; data-model › ConteoPorHechos y Reporte.porEstado;
 * ADR-018). La consulta SQL devuelve HECHOS, no estados; la precedencia vive aquí:
 * ARCHIVADO > RESPONDIDO > EN_TRAMITE > RECIBIDO. Es la segunda copia, deliberada, de
 * `calcularEstado` de la consulta pública: `reportes` no puede importar `consulta` (FR-022), así que
 * la matriz de equivalencia (T008) y la prueba contra `POST /publico/seguimiento` (T017) impiden que
 * las dos se separen.
 */

export type EstadoReporte = 'RECIBIDO' | 'EN_TRAMITE' | 'RESPONDIDO' | 'ARCHIVADO';

/** Orden de presentación: el mismo que la consulta pública. */
export const ESTADOS_DEL_REPORTE: readonly EstadoReporte[] = [
  'RECIBIDO',
  'EN_TRAMITE',
  'RESPONDIDO',
  'ARCHIVADO',
];

/** Los nombres que ve el usuario; coinciden con los del ciudadano (T008 lo comprueba). */
export const NOMBRES_DE_ESTADO_REPORTE: Record<EstadoReporte, string> = {
  RECIBIDO: 'Recibido',
  EN_TRAMITE: 'En trámite',
  RESPONDIDO: 'Respondido',
  ARCHIVADO: 'Archivado',
};

/** Los tres hechos de un expediente (data-model §2). */
export interface HechosDelExpediente {
  /** Existe un registro de archivo. */
  archivado: boolean;
  /** Existe al menos una respuesta. */
  conRespuesta: boolean;
  /** Existe alguna derivación, vigente o no, de cualquier finalidad, devoluciones incluidas. */
  conDerivacion: boolean;
}

export function estadoDesdeHechos(h: HechosDelExpediente): EstadoReporte {
  if (h.archivado) return 'ARCHIVADO';
  if (h.conRespuesta) return 'RESPONDIDO';
  if (h.conDerivacion) return 'EN_TRAMITE';
  return 'RECIBIDO';
}

/** «Pendientes» es una agrupación de dos estados, no un estado (FR-005). */
export function esPendiente(estado: EstadoReporte): boolean {
  return estado === 'RECIBIDO' || estado === 'EN_TRAMITE';
}

/**
 * Una fila de lo que devuelve la lectura: cuántos expedientes tienen esa combinación de hechos
 * (data-model › ConteoPorHechos). Como máximo 8 filas; vacío = cero expedientes.
 */
export interface ConteoPorHechos extends HechosDelExpediente {
  /** Entero ≥ 1. */
  cantidad: number;
}
