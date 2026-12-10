/**
 * Puerto AccesoDocumentos (T049; ADR-015, research D6). Recepción no conoce Derivación: solo
 * pregunta si un área tiene todavía una derivación vigente sobre el expediente.
 */
export interface AccesoDocumentos {
  tieneDerivacionVigente(expedienteId: string, areaId: string): Promise<boolean>;
}

/**
 * Mesa de Partes descarga los documentos de un expediente sin derivar, o de uno que le devolvieron
 * (FR-026 de la 003). La lista de documentos y los datos siguen visibles en cualquier caso.
 */
export async function documentosDisponibles(
  acceso: AccesoDocumentos,
  expediente: { id: string; derivadoEn?: Date | null },
  areaId: string | null | undefined,
): Promise<boolean> {
  if (!expediente.derivadoEn) return true;
  return areaId ? acceso.tieneDerivacionVigente(expediente.id, areaId) : false;
}
