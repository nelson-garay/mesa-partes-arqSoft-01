/**
 * API pública del módulo Observaciones (contracts/api-publica-modulos.md §2). Es lo único que otros
 * módulos y `src/aplicacion.ts` pueden importar (dependency-cruiser › modulos-por-index).
 */
export { crearModuloObservaciones } from './observaciones.module.js';
export type { DependenciasObservaciones, ModuloObservaciones } from './observaciones.module.js';
// Fábrica que solo necesita el pool; la usa aplicacion.ts para inyectarla a otros módulos (fases D y E).
export { crearCondicionObservado } from './infrastructure/postgres-condicion-observado.js';
export type { CondicionObservado } from './infrastructure/postgres-condicion-observado.js';
