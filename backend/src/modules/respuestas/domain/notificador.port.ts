/**
 * Puerto del consumidor (T021; ADR-013, research D12): el aviso de respuesta al administrado. El
 * adaptador arma el correo (plantilla `AVISO_RESPUESTA`, sin el contenido de la respuesta ni la
 * clave) y lo encola en Notificaciones dentro de la unidad de trabajo vigente.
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
  /** Estado de los envíos de un expediente, por id de envío (FR-006). */
  estadosDe(expedienteId: string): Promise<Map<string, EstadoDeAviso>>;
}
