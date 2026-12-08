/**
 * API pública del módulo Notificaciones (contracts/api-publica-modulos.md). Es lo único que otros
 * módulos y src/main.ts pueden importar (dependency-cruiser › modulos-por-index).
 */
export { crearModuloNotificaciones } from './notificaciones.module.js';
export type {
  DependenciasNotificaciones,
  ModuloNotificaciones,
  OpcionesProgramarPublicas,
} from './notificaciones.module.js';
export type { EstadoDeEnvio as EstadoEnvio } from './application/consultar-envios.use-case.js';
export type { MensajeCorreo, AdjuntoCorreo } from './domain/mensaje-correo.js';
export type { ActorExplicito } from './domain/registro-historial.port.js';
