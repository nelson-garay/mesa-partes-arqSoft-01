/** Puerto del consumidor (T021): lo que Respuestas necesita saber del expediente (Recepción). */
export interface ExpedienteParaResponder {
  id: string;
  codigo: string;
  /** Si hay correo al que avisar; el correo mismo solo lo conoce el adaptador del aviso. */
  tieneCorreo: boolean;
  /** Trámite con costo (conformidad del voucher, fase 5). */
  conCosto: boolean;
  sinVoucher: boolean;
}

export interface ConsultaExpedientes {
  /** `null` si el expediente no existe. */
  obtener(expedienteId: string): Promise<ExpedienteParaResponder | null>;
}
