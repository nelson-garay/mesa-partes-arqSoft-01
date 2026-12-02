/**
 * API pública del módulo Administración (contracts/api-publica-modulos.md). Es lo único que
 * otros módulos y src/main.ts pueden importar (dependency-cruiser › modulos-por-index).
 * Expone `verificadorSesion` (US1) y `areas` (US4); `catalogo` llega con US5.
 */
export { crearModuloAdministracion } from './administracion.module.js';
export type {
  ConsultaAreas,
  DependenciasAdministracion,
  ModuloAdministracion,
} from './administracion.module.js';
export type { CrearAdministradorInicialCommand } from './application/crear-administrador-inicial.use-case.js';
