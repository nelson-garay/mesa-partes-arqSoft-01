/**
 * Llamadas a /derivacion/* del personal (003, contracts/openapi.yaml; T077). Derivar lleva una
 * Idempotency-Key por formulario (003 research D2).
 */
import { subirArchivo } from './archivos';
import { solicitar } from './cliente';
import type { AdjuntoTemporal } from './publico';

export type Finalidad = 'ATENCION' | 'CONOCIMIENTO';

export interface Preparacion {
  expedienteId: string;
  codigo: string;
  puedeDerivar: boolean;
  motivoNoPuede: string | null;
  desdeDerivacionId: string | null;
  esIngreso: boolean;
  /** Al derivar quedará además marcado como revisado. */
  revisionPendiente: boolean;
  areaSugerida: { id: string; nombre: string } | null;
  avisoSugerencia: 'SIN_SUGERENCIA_FUERA_DE_CATALOGO' | 'AREA_SUGERIDA_INACTIVA' | null;
  admiteVariosDestinos: boolean;
  finalidadesPermitidas: Finalidad[];
  areasActivas: Array<{ id: string; nombre: string; personalActivo: number }>;
}

export interface SolicitudDerivacion {
  documentoTemporalId?: string;
  destinos: Array<{ areaId: string; finalidad: Finalidad; indicaciones: string }>;
}

export interface ResultadoDerivacion {
  operacionId: string;
  derivaciones: Array<{ id: string; areaDestino: { id: string; nombre: string } }>;
}

export const apiDerivacion = {
  async preparacion(expedienteId: string): Promise<Preparacion> {
    return (
      await solicitar<Preparacion>('GET', `/derivacion/expedientes/${expedienteId}/preparacion`)
    ).datos;
  },

  async derivar(
    expedienteId: string,
    claveIdempotencia: string,
    cuerpo: SolicitudDerivacion,
  ): Promise<ResultadoDerivacion> {
    return (
      await solicitar<ResultadoDerivacion>(
        'POST',
        `/derivacion/expedientes/${expedienteId}/derivaciones`,
        { cuerpo, cabeceras: { 'Idempotency-Key': claveIdempotencia } },
      )
    ).datos;
  },

  subirDocumento(archivo: File): Promise<AdjuntoTemporal> {
    return subirArchivo({ url: '/api/v1/derivacion/adjuntos', archivo });
  },
};
