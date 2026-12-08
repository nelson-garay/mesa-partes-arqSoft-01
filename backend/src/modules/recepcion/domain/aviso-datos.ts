/** Aviso de finalidad del tratamiento de los datos personales (FR-019, Ley N.° 29733). */
export interface AvisoDatos {
  texto: string;
  /** true mientras el instituto no valide el texto (Principio III). */
  pendienteValidacion: boolean;
}
