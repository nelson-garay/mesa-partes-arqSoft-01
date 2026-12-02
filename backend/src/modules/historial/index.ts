/**
 * API pública del módulo Historial (contracts/api-publica-modulos.md). Es lo único que otros
 * módulos y src/main.ts pueden importar (dependency-cruiser › modulos-por-index).
 */
export { crearModuloHistorial } from './historial.module.js';
export type {
  AlertaIntegridadJson,
  DependenciasHistorial,
  ModuloHistorial,
} from './historial.module.js';
export type { AccionEvento, ActorEvento, NuevoEvento, TipoEntidad } from './domain/evento.js';
