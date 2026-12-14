/**
 * Llamadas a /respuestas/* del personal (005, contracts/openapi.yaml; T034). Responder lleva una
 * Idempotency-Key por formulario (ADR-011, research D2 de 003).
 */
import { pedirArchivo, subirArchivo } from './archivos';
import { solicitar } from './cliente';
import type { AdjuntoTemporal } from './publico';

export type EstadoAviso = 'PENDIENTE' | 'ENVIADO' | 'FALLIDO' | 'SIN_CORREO';

export interface PreparacionRespuesta {
  puedeResponder: boolean;
  motivoNoPuede?: string;
  /** El expediente tiene correo: se avisará al administrado. */
  tieneCorreo?: boolean;
}

export interface DocumentoDeRespuesta {
  id: string;
  nombre: string;
  tipoMime: string;
  tamanoBytes: number;
}

export interface RespuestaDelArea {
  id: string;
  expedienteId: string;
  /** Respuesta anterior que esta corrige, si la hay. */
  corrigeId: string | null;
  /** Nombre del área tal como se copió al registrar (el contrato no envía su id). */
  area: string;
  /** Nombre de usuario del responsable (o su rol si no se resolvió); solo para el personal. */
  responsable: string;
  registradaEn: string;
  texto: string;
  documentos: DocumentoDeRespuesta[];
  aviso: { estado: EstadoAviso; intentos?: number; enviadoEn?: string | null };
}

export interface NuevaRespuesta {
  texto: string;
  adjuntos?: string[];
  corrigeId?: string;
}

export const apiRespuestas = {
  async preparacion(expedienteId: string): Promise<PreparacionRespuesta> {
    return (
      await solicitar<PreparacionRespuesta>(
        'GET',
        `/respuestas/expedientes/${expedienteId}/preparacion`,
      )
    ).datos;
  },

  subirAdjunto(archivo: File): Promise<AdjuntoTemporal> {
    return subirArchivo({ url: '/api/v1/respuestas/adjuntos', archivo });
  },

  async responder(
    expedienteId: string,
    claveIdempotencia: string,
    cuerpo: NuevaRespuesta,
  ): Promise<RespuestaDelArea> {
    return (
      await solicitar<RespuestaDelArea>(
        'POST',
        `/respuestas/expedientes/${expedienteId}/respuestas`,
        {
          cuerpo,
          cabeceras: { 'Idempotency-Key': claveIdempotencia },
        },
      )
    ).datos;
  },

  async listar(expedienteId: string): Promise<RespuestaDelArea[]> {
    return (
      await solicitar<RespuestaDelArea[]>(
        'GET',
        `/respuestas/expedientes/${expedienteId}/respuestas`,
      )
    ).datos;
  },

  descargarDocumento(
    expedienteId: string,
    respuestaId: string,
    documentoId: string,
  ): Promise<Blob> {
    return pedirArchivo(
      'GET',
      `/api/v1/respuestas/expedientes/${expedienteId}/respuestas/${respuestaId}/documentos/${documentoId}`,
    );
  },
};
