/**
 * Llamadas a /observaciones/* del personal (004, contracts/openapi.yaml; T075). Observar lleva una
 * Idempotency-Key por formulario (ADR-011). Solo las áreas con atención vigente observan: Mesa de
 * Partes no tiene ninguna acción de observar (FR-003).
 */
import { pedirArchivo } from './archivos';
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

/** La versión que un documento de subsanación reemplaza (nula si agrega). */
export interface VersionReemplazada {
  documentoId: string;
  origen: 'RECEPCION' | 'SUBSANACION';
  nombre: string;
}

/** Un documento incorporado por una subsanación (FR-029). La huella se verifica al descargarlo. */
export interface DocumentoDeSubsanacion {
  id: string;
  orden: number;
  accion: 'AGREGA' | 'REEMPLAZA';
  clase: 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';
  nombre: string;
  tipoMime: 'application/pdf' | 'application/zip';
  tamanoBytes: number;
  incorporadoEn: string;
  huella: string;
  reemplaza: VersionReemplazada | null;
}

export interface SubsanacionDelArea {
  id: string;
  recibidaEn: string;
  documentos: DocumentoDeSubsanacion[];
}

/** Una observación del expediente tal como la ve el área, de la más reciente a la más antigua. */
export interface ObservacionDelArea extends ObservacionRegistrada {
  vigente: boolean;
  subsanacion: SubsanacionDelArea | null;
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

  async listar(expedienteId: string): Promise<ObservacionDelArea[]> {
    const { datos } = await solicitar<{ observaciones: ObservacionDelArea[] }>(
      'GET',
      `/observaciones/expedientes/${expedienteId}/observaciones`,
    );
    return datos.observaciones;
  },

  /**
   * Una versión de un documento de subsanación. El servidor comprueba el acceso por derivación vigente,
   * verifica la huella y registra el evento antes de entregar (FR-029, FR-033; ADR-030). Las versiones
   * presentadas en el ingreso se descargan por `apiDerivacion.descargarDocumento`.
   */
  descargarDocumento(
    expedienteId: string,
    subsanacionId: string,
    documentoId: string,
  ): Promise<Blob> {
    return pedirArchivo(
      'GET',
      `/api/v1/observaciones/expedientes/${expedienteId}/subsanaciones/${subsanacionId}/documentos/${documentoId}`,
    );
  },
};
