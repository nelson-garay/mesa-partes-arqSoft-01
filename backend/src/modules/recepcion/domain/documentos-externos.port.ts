/**
 * Documentos guardados en el volumen `documentos/` que pertenecen a otro módulo (T178; FR-033 de
 * 003, ADR-015). Lo declara Recepción, que es quien verifica el volumen; `aplicacion.ts` lo
 * conecta con Derivación sin que Recepción importe ese módulo. Solo lectura: no hay forma de
 * borrar ni modificar desde aquí.
 */
export interface DocumentosExternos {
  /** Ruta relativa al volumen y huella SHA-256 de cada documento ajeno. */
  todosLosDocumentos(): Promise<Array<{ ruta: string; sha256: Buffer }>>;
}
