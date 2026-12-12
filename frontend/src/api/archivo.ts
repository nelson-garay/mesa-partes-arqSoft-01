/**
 * Llamadas del archivo del expediente (005, historia 4; contracts/openapi.yaml › Archivo; T096).
 * Archivar lleva una Idempotency-Key por diálogo (ADR-011, research D2 de 003).
 */
import { solicitar } from './cliente';

export type TituloArchivo = 'AREA' | 'MESA_DE_PARTES';

export type MotivoNoPuedeArchivar =
  | 'SIN_ATENCION_VIGENTE'
  | 'PENDIENTE_DE_RECEPCION'
  | 'EXPEDIENTE_DERIVADO'
  | 'EXIGE_RESPUESTA'
  | 'YA_ARCHIVADO'
  | 'ROL_SIN_PERMISO';

export interface PreparacionArchivo {
  puedeArchivar: boolean;
  titulo?: TituloArchivo;
  motivoNoPuede?: MotivoNoPuedeArchivar;
}

export interface ArchivoDelExpediente {
  expedienteId: string;
  archivadoEn: string;
  area: string;
  archivadoPor?: string;
  titulo: TituloArchivo;
  motivo: string;
}

export interface ResumenArchivado {
  expedienteId: string;
  codigo: string;
  tipoTramite?: string | null;
  administrado?: string | null;
  archivadoEn: string;
  area: string;
  archivadoPor?: string;
}

export interface FiltrosArchivados {
  desde?: string;
  hasta?: string;
  codigo?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export interface PaginaArchivados {
  total: number;
  pagina: number;
  tamanoPagina: number;
  items: ResumenArchivado[];
}

/** Por qué no se puede archivar, en lenguaje del personal. */
export const TEXTOS_NO_PUEDE_ARCHIVAR: Record<MotivoNoPuedeArchivar, string> = {
  SIN_ATENCION_VIGENTE: 'Su área no tiene la atención vigente de este expediente.',
  PENDIENTE_DE_RECEPCION: 'Hay una derivación de su área pendiente de recepción.',
  EXPEDIENTE_DERIVADO: 'El expediente ya fue derivado: archívelo el área que lo atiende.',
  EXIGE_RESPUESTA: 'Antes de archivar, el área debe registrar una respuesta.',
  YA_ARCHIVADO: 'El expediente ya está archivado.',
  ROL_SIN_PERMISO: 'Su rol no puede archivar expedientes.',
};

export const apiArchivo = {
  async preparacion(expedienteId: string): Promise<PreparacionArchivo> {
    return (
      await solicitar<PreparacionArchivo>(
        'GET',
        `/derivacion/expedientes/${expedienteId}/archivo/preparacion`,
      )
    ).datos;
  },

  async archivar(
    expedienteId: string,
    claveIdempotencia: string,
    cuerpo: { motivo: string },
  ): Promise<ArchivoDelExpediente> {
    return (
      await solicitar<ArchivoDelExpediente>(
        'POST',
        `/derivacion/expedientes/${expedienteId}/archivo`,
        { cuerpo, cabeceras: { 'Idempotency-Key': claveIdempotencia } },
      )
    ).datos;
  },

  async archivados(filtros: FiltrosArchivados = {}): Promise<PaginaArchivados> {
    const consulta = new URLSearchParams();
    for (const [k, v] of Object.entries(filtros)) {
      if (v !== undefined && v !== '') consulta.set(k, String(v));
    }
    const texto = consulta.toString();
    return (
      await solicitar<PaginaArchivados>('GET', `/derivacion/archivados${texto ? `?${texto}` : ''}`)
    ).datos;
  },
};
