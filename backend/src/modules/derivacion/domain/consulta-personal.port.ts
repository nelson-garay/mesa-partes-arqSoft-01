/** El personal de Administración, visto por Derivación (T065): cantidades y nombres de usuario. */
export interface ConsultaPersonal {
  /** Usuarios activos que pueden recibir, por área. Un área sin ninguno no aparece. */
  activosPorArea(areaIds?: string[]): Promise<Map<string, number>>;
  nombresDeUsuario(ids: string[]): Promise<Map<string, string>>;
}
