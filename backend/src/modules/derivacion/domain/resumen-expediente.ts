/** Lo que Derivación necesita saber de un expediente de Recepción (T063; research D1). */
export interface ResumenExpediente {
  id: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  /** El área destino congelada en las condiciones del trámite; null fuera del catálogo. */
  areaDestinoId: string | null;
  claseDocumento: string | null;
  revisadoEn: Date | null;
  derivadoEn: Date | null;
}
