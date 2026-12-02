/**
 * Llamadas a /historial (contracts/openapi.yaml › Verificacion, AlertaIntegridad): verificación
 * de integridad a pedido y revisión de alertas (FR-029). Solo para el Administrador del sistema.
 */
import { solicitar } from './cliente';

export type TipoHallazgo =
  'HUELLA_INVALIDA' | 'SECUENCIA_FALTANTE' | 'NO_COINCIDE_CON_ANCLA' | 'SIN_ANCLA';

export interface AlertaIntegridad {
  id: string;
  verificacionId: string;
  creadaEn: string;
  estado: 'ALTERADA' | 'ERROR';
  primeraSecuenciaAfectada: number | null;
  hallazgos: TipoHallazgo[];
}

export type EstadoVerificacion = 'PENDIENTE' | 'EN_CURSO' | 'CORRECTA' | 'ALTERADA' | 'ERROR';

export interface Verificacion {
  id: string;
  origen: 'PROGRAMADA' | 'MANUAL';
  estado: EstadoVerificacion;
  iniciadaEn: string | null;
  finalizadaEn: string | null;
  eventosVerificados: number;
  primeraSecuenciaAfectada: number | null;
}

export const ESTADOS_FINALES: readonly EstadoVerificacion[] = ['CORRECTA', 'ALTERADA', 'ERROR'];

/** Qué significa cada hallazgo, en palabras del personal. */
export const TEXTO_DEL_HALLAZGO: Record<TipoHallazgo, string> = {
  HUELLA_INVALIDA: 'La huella de un evento no coincide con su contenido (fue modificado).',
  SECUENCIA_FALTANTE: 'Falta un evento en la numeración del historial (fue borrado).',
  NO_COINCIDE_CON_ANCLA:
    'El historial no coincide con su registro externo de control (eventos modificados, borrados o insertados).',
  SIN_ANCLA: 'Falta el registro externo de control del historial, o algún evento no figura en él.',
};

export const apiHistorial = {
  async solicitarVerificacion(): Promise<Verificacion> {
    return (await solicitar<Verificacion>('POST', '/historial/verificaciones')).datos;
  },
  async obtenerVerificacion(id: string): Promise<Verificacion> {
    return (await solicitar<Verificacion>('GET', `/historial/verificaciones/${id}`)).datos;
  },
  async revisarAlerta(id: string): Promise<void> {
    await solicitar('POST', `/historial/alertas/${id}/revision`);
  },
};
