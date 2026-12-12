/**
 * Hechos neutros del seguimiento público (T062; research D6, FR-014). Es lo único que Derivación
 * entrega a la consulta del administrado: ni `indicaciones`, ni `responsable_*`, ni documentos de
 * derivación, ni motivos de devolución. Derivación no sabe quién los consume (ADR-015).
 */
export interface HechosDeDerivacion {
  areaDestinoId: string;
  finalidad: 'ATENCION' | 'CONOCIMIENTO';
  esDevolucion: boolean;
  creadaEn: Date;
  recibidaEn: Date | null;
  /** Pendiente de recepción o recibida: aún sin cerrar. */
  vigente: boolean;
}

/** El acto de archivo, sin motivo ni responsable (migración 012). */
export interface HechosDeArchivo {
  archivadoEn: Date;
  areaId: string | null;
}

export interface SeguimientoPublico {
  hechosDe(expedienteId: string): Promise<{
    derivaciones: HechosDeDerivacion[];
    archivo: HechosDeArchivo | null;
  }>;
}
