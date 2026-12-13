/**
 * Puerto del consumidor (ADR-013, ADR-029): el aviso de observación al administrado. El adaptador arma
 * el correo (plantilla `AVISO_OBSERVACION`, sin el motivo ni la clave) y lo encola en Notificaciones
 * dentro de la unidad de trabajo vigente.
 */
export interface EstadoDeAviso {
  estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO';
  intentos: number;
  enviadoEn: Date | null;
}

export interface Notificador {
  /** Encola el aviso con el `envioId` ya generado; Notificaciones lo guarda tal cual. */
  programarAviso(
    aviso: { expedienteId: string; expedienteCodigo: string },
    opciones: { envioId: string },
  ): Promise<void>;
  /** Estado de los envíos de un expediente, por id de envío (FR-012). */
  estadosDe(expedienteId: string): Promise<Map<string, EstadoDeAviso>>;
}
