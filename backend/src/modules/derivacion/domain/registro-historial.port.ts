/** Eventos de Derivación, siempre sobre el expediente y sin datos personales (T065; research D12). */
export type AccionDerivacion =
  | 'EXPEDIENTE_DERIVADO'
  | 'DOCUMENTO_DERIVACION_INCORPORADO'
  | 'DERIVACION_RECIBIDA'
  | 'DERIVACION_DEVUELTA'
  | 'DOCUMENTO_DESCARGADO'
  | 'DOCUMENTO_ALTERADO'
  | 'EXPEDIENTE_ARCHIVADO'
  | 'ACCESO_DENEGADO';

export interface EventoDerivacion {
  accion: AccionDerivacion;
  entidad: { tipo: 'EXPEDIENTE'; id: string; etiqueta: string };
  detalle: Record<string, unknown>;
}

export interface RegistroHistorial {
  registrar(evento: EventoDerivacion): Promise<void>;
}
