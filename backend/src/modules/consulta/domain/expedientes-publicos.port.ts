/** Puerto ExpedientesPublicos del consumidor (T055): localizar por código; solo Recepción lo implementa. */
export interface ExpedientePublico {
  id: string;
  codigo: string;
  /** Es el único lugar que expone el hash; solo lo usa el verificador. */
  claveHash: string;
  recibidoEn: Date;
  tipoTramite: string | null;
}

export interface ExpedientesPublicos {
  localizar(codigo: string): Promise<ExpedientePublico | null>;
}
