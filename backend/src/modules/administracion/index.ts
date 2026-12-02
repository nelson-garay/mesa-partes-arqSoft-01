/**
 * API pública del módulo Administración (contracts/api-publica-modulos.md). Es lo único que
 * otros módulos y src/main.ts pueden importar (dependency-cruiser › modulos-por-index).
 * `verificadorSesion` (US1), `areas` (US4) y `catalogo` (US5) se agregan en sus historias.
 */
export { crearModuloAdministracion } from './administracion.module.js';
export type { DependenciasAdministracion, ModuloAdministracion } from './administracion.module.js';
export type { CrearAdministradorInicialCommand } from './application/crear-administrador-inicial.use-case.js';
