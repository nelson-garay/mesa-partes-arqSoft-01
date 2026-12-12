/**
 * Acceso por expediente (T020; ADR-015, research D5 y D16). Derivación es la única fuente de esta
 * regla: Recepción y Administración declaran sus propios puertos y `aplicacion.ts` les inyecta la
 * consulta.
 */
import type { Finalidad } from './finalidad.js';

/** Lo que decide la regla de acceso a partir de las derivaciones vigentes (003, sin cambios). */
export interface AccesoBase {
  /** Datos del administrado. */
  datos: boolean;
  documentos: boolean;
  /** El voucher solo con una derivación vigente de ATENCION (research D5). */
  voucher: boolean;
  motivo: 'DERIVACION_VIGENTE' | 'SIN_DERIVACION_VIGENTE';
}

/**
 * El acceso de un área a un expediente. `archivado` se agrega en la 005 (RN-04): el expediente
 * archivado conserva exactamente los mismos `datos`, `documentos`, `voucher` y `motivo` (FR-025),
 * porque sus derivaciones siguen vigentes.
 */
export interface Acceso extends AccesoBase {
  /** Solo está presente (y es `true`) si el expediente está archivado: 003 no cambia de forma. */
  archivado?: true;
}

/** `finalidades`: las de las derivaciones vigentes del área sobre el expediente. */
export function calcularAcceso(finalidades: readonly Finalidad[]): AccesoBase {
  const vigente = finalidades.length > 0;
  return {
    datos: vigente,
    documentos: vigente,
    voucher: finalidades.includes('ATENCION'),
    motivo: vigente ? 'DERIVACION_VIGENTE' : 'SIN_DERIVACION_VIGENTE',
  };
}

export interface ConsultaAcceso {
  tieneDerivacionVigente(expedienteId: string, areaId: string): Promise<boolean>;
  accesoDeArea(expedienteId: string, areaId: string): Promise<Acceso>;
  /**
   * Derivaciones hacia el área que requieren acción: PENDIENTE_RECEPCION de cualquier finalidad, o
   * RECIBIDA de ATENCION. Una de conocimiento ya recibida no cuenta, aunque siga dando acceso
   * (research D16; alcance [PENDIENTE] de validación con el instituto). Las de un expediente
   * archivado no cuentan: no hay nada que hacer sobre ellas (005, FR-025).
   */
  contarPendientesDeAccion(areaId: string): Promise<number>;
}
