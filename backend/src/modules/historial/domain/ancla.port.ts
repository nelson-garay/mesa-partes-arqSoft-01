/**
 * Puerto Ancla (T031, research D3): registro externo de control (FR-029, SC-002) con una línea
 * `fecha|secuencia|hash` por cada evento confirmado, fuera de la base de datos.
 */
export interface LineaAncla {
  fechaHora: Date;
  secuencia: bigint;
  hash: Buffer;
}

export interface Ancla {
  /** Anexa la línea del evento. Nunca lanza: si no puede escribir, lo deja en el log. */
  anexar(linea: LineaAncla): Promise<void>;
  /** Todas las líneas indexadas por secuencia, o `null` si el ancla no existe. */
  leerPorSecuencia(): Promise<Map<bigint, LineaAncla> | null>;
}
