/**
 * Puerto del consumidor (ADR-015, ADR-027): la sección crítica por expediente. Lo implementa
 * `crearCompuertaExpediente(pool)` de Derivación, inyectada por `aplicacion.ts`; Observaciones no
 * importa a Derivación.
 */
export interface EstadoParaActuar {
  /** El área tiene una derivación de ATENCIÓN recibida (RECIBIDA). */
  atencionVigente: boolean;
  /** Su derivación de atención aún no se recibió (PENDIENTE_RECEPCION). */
  pendienteDeRecepcion: boolean;
  /** Solo tiene derivaciones de CONOCIMIENTO vigentes. */
  soloConocimiento: boolean;
  /** El expediente está archivado: solo lectura. */
  archivado: boolean;
}

export interface CompuertaExpediente {
  /**
   * Observar: toma el bloqueo `derivacion:<id>` y lee la situación del área dentro de la transacción
   * abierta. Falla fuera de una unidad de trabajo.
   */
  adquirir(expedienteId: string, areaId: string): Promise<EstadoParaActuar>;
  /** Solo lectura, sin bloqueo: para decidir si se ofrece «Observar». */
  consultar(expedienteId: string, areaId: string): Promise<EstadoParaActuar>;
  /** Subsanar (fase B): el mismo bloqueo, sin área; devuelve si el expediente está archivado. */
  bloquear(expedienteId: string): Promise<{ archivado: boolean }>;
}
