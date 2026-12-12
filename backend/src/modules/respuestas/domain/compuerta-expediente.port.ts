/**
 * Puerto del consumidor (T021; ADR-015, research D11): la sección crítica por expediente. Lo
 * implementa `crearCompuertaExpediente(pool)` de Derivación, inyectada por `aplicacion.ts`;
 * Respuestas no importa a Derivación.
 */
export interface EstadoParaActuar {
  /** El área tiene una derivación de ATENCIÓN recibida (RECIBIDA). */
  atencionVigente: boolean;
  /** Su derivación de atención aún no se recibió (PENDIENTE_RECEPCION). */
  pendienteDeRecepcion: boolean;
  /** Solo tiene derivaciones de CONOCIMIENTO vigentes. */
  soloConocimiento: boolean;
  /** El expediente está archivado: solo lectura (se llena desde la fase 3). */
  archivado: boolean;
}

export interface CompuertaExpediente {
  /**
   * Toma el bloqueo `derivacion:<id>` y lee la situación dentro de la transacción abierta. Falla
   * fuera de una unidad de trabajo.
   */
  adquirir(expedienteId: string, areaId: string): Promise<EstadoParaActuar>;
  /** Solo lectura, sin bloqueo y sin unidad de trabajo: para decidir si se ofrece «Responder». */
  consultar(expedienteId: string, areaId: string): Promise<EstadoParaActuar>;
}
