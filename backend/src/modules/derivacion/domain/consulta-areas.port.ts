/** Las áreas de Administración, vistas por Derivación (T065). */
export interface AreaConEstado {
  id: string;
  nombre: string;
  activa: boolean;
}

export interface ConsultaAreas {
  obtener(areaId: string): Promise<AreaConEstado | null>;
  listarActivas(): Promise<Array<{ id: string; nombre: string }>>;
  /** Lee las áreas bloqueándolas contra su desactivación hasta el final (research D16). */
  bloquearActivas(areaIds: string[]): Promise<AreaConEstado[]>;
}
