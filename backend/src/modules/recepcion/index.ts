/**
 * API pública del módulo Recepción (contracts/api-publica-modulos.md). Es lo único que otros
 * módulos y src/main.ts pueden importar (dependency-cruiser › modulos-por-index).
 */
export { crearModuloRecepcion } from './recepcion.module.js';
export type { DependenciasRecepcion, ModuloRecepcion } from './recepcion.module.js';
export type { ResumenExpediente } from './domain/expediente.repository.js';
