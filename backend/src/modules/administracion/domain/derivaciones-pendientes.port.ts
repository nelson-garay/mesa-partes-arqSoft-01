/**
 * Puerto hacia Derivación (T023; ADR-015, research D16). Administración no importa ese módulo:
 * `aplicacion.ts` le inyecta la consulta.
 */
export interface DerivacionesPendientesDeArea {
  /** Derivaciones hacia el área que requieren acción (alcance [PENDIENTE] de validación). */
  contar(areaId: string): Promise<number>;
}
