/**
 * Del `Reporte` del dominio al JSON del contrato (T031; contracts/openapi.yaml › Reporte). Lista blanca:
 * solo conteos y los ecos de la petición; no hay ningún campo de expediente que mapear (FR-010, FR-013),
 * y el mismo mapa sirve para todos los roles.
 */
import type { Reporte } from '../domain/reporte.js';

const DESFASE_LIMA_MS = 5 * 60 * 60 * 1000;

/** Instante con el desfase de Lima (`2026-12-12T10:30:00-05:00`): Lima es UTC−5 todo el año. */
export function instanteEnLima(fecha: Date): string {
  return `${new Date(fecha.getTime() - DESFASE_LIMA_MS).toISOString().slice(0, 19)}-05:00`;
}

export function reporteAJson(r: Reporte) {
  return {
    periodo: {
      tipo: r.periodo.tipo,
      valor: r.periodo.valor,
      desde: r.periodo.desde,
      hasta: r.periodo.hasta,
    },
    alcance:
      r.alcance.tipo === 'GLOBAL'
        ? { tipo: 'GLOBAL' as const }
        : {
            tipo: 'AREA' as const,
            areaId: r.alcance.areaId,
            ...(r.alcance.areaNombre === null ? {} : { areaNombre: r.alcance.areaNombre }),
          },
    filtros: { estado: r.filtros.estado, areaId: r.filtros.areaId },
    total: r.total,
    porEstado: {
      RECIBIDO: r.porEstado.RECIBIDO,
      EN_TRAMITE: r.porEstado.EN_TRAMITE,
      RESPONDIDO: r.porEstado.RESPONDIDO,
      ARCHIVADO: r.porEstado.ARCHIVADO,
    },
    pendientes: r.pendientes,
    generadoEn: instanteEnLima(r.generadoEn),
    avisoEstadoActual: r.avisoEstadoActual,
  };
}
