/**
 * Alerta de integridad (T075; FR-029, H2-E6). data-model.md › alerta_integridad.verificacion_id,
 * alerta_integridad.revisada_por, alerta_integridad.revisada_en.
 * Se crea una por cada verificación ALTERADA o ERROR. Mientras nadie la revise, se muestra a todo
 * Administrador del sistema al iniciar sesión; el motivo y la primera secuencia afectada se leen
 * de su verificación.
 */
import type { TipoHallazgo } from './verificacion-integridad.js';

export interface AlertaIntegridad {
  id: string;
  verificacionId: string;
  creadaEn: Date;
  /** Resultado de la verificación que la generó. */
  estado: 'ALTERADA' | 'ERROR';
  primeraSecuenciaAfectada: bigint | null;
  /** Tipos de hallazgo; con ERROR, el motivo (p. ej., SIN_ANCLA). Vacío si no pudo completarse. */
  hallazgos: TipoHallazgo[];
}
