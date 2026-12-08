/**
 * API pública del módulo Derivación (T022; contracts/api-publica-modulos.md). Por ahora solo la
 * consulta de acceso (ADR-015); el módulo completo llega con las historias de la 003.
 */
export { crearConsultaAcceso } from './infrastructure/postgres-consulta-acceso.js';
export type { Acceso, ConsultaAcceso } from './domain/acceso.js';
