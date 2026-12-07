/** Puerto Catalogo (T048): lo implementa el adaptador de Administración (su index.ts). */
export interface CondicionOfrecible {
  id: string;
  tipoTramiteId: string;
  nombreTipo: string;
  numeroVersion: number;
  requisitos: string[];
  costo: string;
  plazoDiasHabiles: number;
  areaDestinoId: string;
}

export interface Catalogo {
  /** Sin caché y con FOR SHARE; null si el tipo no es ofrecible en este momento. */
  condicionOfrecible(tipoTramiteId: string): Promise<CondicionOfrecible | null>;
}
