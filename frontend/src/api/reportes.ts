/**
 * Llamadas de los reportes (007; contracts/openapi.yaml › Reporte). Solo conteos: ninguna
 * respuesta trae un código ni datos de un expediente. El alcance lo decide el servidor con el rol
 * y el área de la sesión; `areaId` solo lo puede enviar el Operador (ADR-021).
 */
import { solicitar } from './cliente';

export type TipoPeriodo = 'DIA' | 'MES' | 'ANIO';
export type EstadoPublico = 'RECIBIDO' | 'EN_TRAMITE' | 'RESPONDIDO' | 'ARCHIVADO';

export const ESTADOS_PUBLICOS: EstadoPublico[] = [
  'RECIBIDO',
  'EN_TRAMITE',
  'RESPONDIDO',
  'ARCHIVADO',
];

export const NOMBRES_DE_ESTADO_PUBLICO: Record<EstadoPublico, string> = {
  RECIBIDO: 'Recibido',
  EN_TRAMITE: 'En trámite',
  RESPONDIDO: 'Respondido',
  ARCHIVADO: 'Archivado',
};

export interface Reporte {
  periodo: { tipo: TipoPeriodo; valor: string; desde: string; hasta: string };
  alcance: { tipo: 'GLOBAL' | 'AREA'; areaId?: string; areaNombre?: string };
  filtros: { estado: EstadoPublico | null; areaId: string | null };
  total: number;
  porEstado: Record<EstadoPublico, number>;
  pendientes: number;
  generadoEn: string;
  avisoEstadoActual: string;
}

export interface FiltrosReporte {
  periodo: TipoPeriodo;
  valor: string;
  /** De presentación: la respuesta trae siempre los cuatro estados (decisión F). */
  estado?: EstadoPublico | '';
  /** Solo el Operador; los demás roles reciben 400 FILTRO_NO_PERMITIDO. */
  areaId?: string;
}

export const apiReportes = {
  async expedientes(filtros: FiltrosReporte): Promise<Reporte> {
    const consulta = new URLSearchParams({ periodo: filtros.periodo, valor: filtros.valor });
    if (filtros.estado) consulta.set('estado', filtros.estado);
    if (filtros.areaId) consulta.set('areaId', filtros.areaId);
    return (await solicitar<Reporte>('GET', `/reportes/expedientes?${consulta.toString()}`)).datos;
  },
};
