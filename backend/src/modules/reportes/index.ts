/**
 * API pública del módulo Reportes (T005; contracts/api-publica-modulos.md). Es una hoja: ningún
 * módulo la importa; solo `aplicacion.ts` la compone. Los puertos y los tipos de dominio no se
 * exportan: son de uso interno.
 */
export { crearModuloReportes } from './reportes.module.js';
export type { DependenciasReportes, ModuloReportes } from './reportes.module.js';
