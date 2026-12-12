/**
 * Puerto SeguimientoPublico del consumidor (T055; ADR-015): los hechos neutros de Derivación que
 * alimentan el estado y el recorrido. Sin textos, roles, nombres de personal, indicaciones ni
 * documentos de derivación: por construcción no pueden llegar a la consulta pública (FR-014).
 */
export interface HechosDeDerivacion {
  areaDestinoId: string;
  finalidad: 'ATENCION' | 'CONOCIMIENTO';
  esDevolucion: boolean;
  creadaEn: Date;
  recibidaEn: Date | null;
  vigente: boolean;
}

/** Quién archivó (el área) y cuándo. Hasta la fase 3 no hay archivo. */
export interface HechosDeArchivo {
  archivadoEn: Date;
  areaId: string | null;
}

/** De una respuesta: lo justo para el estado y el recorrido. */
export interface HechosDeRespuesta {
  id: string;
  areaId: string;
  areaNombre: string;
  registradaEn: Date;
}

export interface HechosDeSeguimiento {
  derivaciones: HechosDeDerivacion[];
  archivo: HechosDeArchivo | null;
}

export interface SeguimientoDeDerivacion {
  hechosDe(expedienteId: string): Promise<HechosDeSeguimiento>;
}
