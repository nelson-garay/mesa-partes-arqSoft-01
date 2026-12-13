/** Puerto del consumidor: lo que Observaciones necesita saber del expediente (Recepción). */
export interface ExpedienteParaObservar {
  id: string;
  codigo: string;
  /** Si hay correo al que avisar; el correo mismo solo lo conoce el adaptador del aviso. */
  tieneCorreo: boolean;
}

/** Un documento presentado al ingresar (de solo lectura). */
export interface DocumentoPresentado {
  id: string;
  clase: 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';
  nombreOriginal: string;
  incorporadoEn: Date;
}

export interface ConsultaExpedientes {
  /** `null` si el expediente no existe. */
  obtener(expedienteId: string): Promise<ExpedienteParaObservar | null>;
  /** Documentos presentados al ingresar, del más antiguo al más reciente. */
  documentosPresentados(expedienteId: string): Promise<DocumentoPresentado[]>;
  /** «<tipo de documento> <número>» para el historial (ADR-030), o `null` si no existe. */
  identidadParaHistorial(expedienteId: string): Promise<string | null>;
}
