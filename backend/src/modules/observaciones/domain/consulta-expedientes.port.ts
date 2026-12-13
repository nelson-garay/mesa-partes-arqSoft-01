/** Puerto del consumidor: lo que Observaciones necesita saber del expediente (Recepción). */
export interface ExpedienteParaObservar {
  id: string;
  codigo: string;
  /** Si hay correo al que avisar; el correo mismo solo lo conoce el adaptador del aviso. */
  tieneCorreo: boolean;
}

export interface ConsultaExpedientes {
  /** `null` si el expediente no existe. */
  obtener(expedienteId: string): Promise<ExpedienteParaObservar | null>;
}
