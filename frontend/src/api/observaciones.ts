/**
 * Llamadas a /observaciones/* del personal (004, contracts/openapi.yaml; T075). Observar lleva una
 * Idempotency-Key por formulario (ADR-011). Solo las áreas con atención vigente observan: Mesa de
 * Partes no tiene ninguna acción de observar (FR-003).
 */
import { solicitar } from './cliente';
import type { EstadoAviso } from './respuestas';

export type MotivoNoPuedeObservar =
  | 'ROL_SIN_PERMISO'
  | 'SOLO_CONOCIMIENTO'
  | 'SIN_ATENCION_VIGENTE'
  | 'EXPEDIENTE_ARCHIVADO'
  | 'OBSERVACION_YA_VIGENTE';

export interface PreparacionObservacion {
  puedeObservar: boolean;
  motivo?: MotivoNoPuedeObservar | null;
}

export interface EnvioDeAviso {
  estado: EstadoAviso;
  intentos?: number;
  enviadoEn?: string | null;
}

export interface ObservacionRegistrada {
  id: string;
  expedienteId: string;
  numero: number;
  motivo: string;
  area: string;
  registradaEn: string;
  aviso: EnvioDeAviso;
}

export const apiObservaciones = {
  async preparacion(expedienteId: string): Promise<PreparacionObservacion> {
    return (
      await solicitar<PreparacionObservacion>(
        'GET',
        `/observaciones/expedientes/${expedienteId}/preparacion`,
      )
    ).datos;
  },

  async registrar(
    expedienteId: string,
    claveIdempotencia: string,
    motivo: string,
  ): Promise<ObservacionRegistrada> {
    return (
      await solicitar<ObservacionRegistrada>(
        'POST',
        `/observaciones/expedientes/${expedienteId}/observaciones`,
        { cuerpo: { motivo }, cabeceras: { 'Idempotency-Key': claveIdempotencia } },
      )
    ).datos;
  },

  async listar(expedienteId: string): Promise<ObservacionRegistrada[]> {
    const { datos } = await solicitar<{ observaciones: ObservacionRegistrada[] }>(
      'GET',
      `/observaciones/expedientes/${expedienteId}/observaciones`,
    );
    return datos.observaciones;
  },
};
