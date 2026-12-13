/**
 * Compuerta por expediente (T026; ADR-011, ADR-015, research D11): la sección crítica que
 * comparten Derivación y los módulos que actúan sobre un expediente (Respuestas). Derivación es
 * dueña del bloqueo `derivacion:<expediente>` y de la situación del área; los otros módulos
 * declaran su propio puerto y `aplicacion.ts` les inyecta esta fábrica.
 */
export interface EstadoParaActuar {
  /** El área tiene una derivación de ATENCIÓN recibida (RECIBIDA). */
  atencionVigente: boolean;
  /** Su derivación de atención aún no se recibió (PENDIENTE_RECEPCION). */
  pendienteDeRecepcion: boolean;
  /** Solo tiene derivaciones de CONOCIMIENTO vigentes. */
  soloConocimiento: boolean;
  /** El expediente está archivado: solo lectura (marca `archivada_en`, leída bajo el bloqueo). */
  archivado: boolean;
}

export interface FilaVigente {
  finalidad: 'ATENCION' | 'CONOCIMIENTO';
  estado: 'PENDIENTE_RECEPCION' | 'RECIBIDA';
}

/** Calcula el estado del área a partir de sus derivaciones vigentes sobre el expediente. */
export function estadoDeArea(
  vigentes: readonly FilaVigente[],
  archivado: boolean,
): EstadoParaActuar {
  const atencion = vigentes.filter((v) => v.finalidad === 'ATENCION');
  return {
    atencionVigente: atencion.some((v) => v.estado === 'RECIBIDA'),
    pendienteDeRecepcion:
      atencion.length > 0 && atencion.every((v) => v.estado === 'PENDIENTE_RECEPCION'),
    soloConocimiento: vigentes.length > 0 && atencion.length === 0,
    archivado,
  };
}

export interface CompuertaExpediente {
  /**
   * Toma el mismo bloqueo por expediente que usa 003 y lee la situación dentro de la transacción
   * abierta. Falla fuera de una unidad de trabajo.
   */
  adquirir(expedienteId: string, areaId: string): Promise<EstadoParaActuar>;
  /** Solo lectura, sin bloqueo y sin unidad de trabajo. */
  consultar(expedienteId: string, areaId: string): Promise<EstadoParaActuar>;
  /**
   * 004 (ADR-027, H5): toma el MISMO bloqueo por expediente sin necesitar un área y lee solo si está
   * archivado. Para quien actúa sin área (la subsanación del administrado). Falla fuera de una
   * unidad de trabajo. Cambio aditivo: no altera `adquirir` ni `consultar`.
   */
  bloquear(expedienteId: string): Promise<{ archivado: boolean }>;
}
