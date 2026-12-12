/**
 * API pública del módulo Respuestas (T011, T029; contracts/api-publica-modulos.md).
 */
export { crearModuloRespuestas } from './respuestas.module.js';
export type { DependenciasRespuestas, ModuloRespuestas } from './respuestas.module.js';
export { crearDocumentosRespuesta } from './infrastructure/postgres-documentos-respuesta.js';
