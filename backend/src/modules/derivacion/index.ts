/**
 * API pública del módulo Derivación (T022, T075; contracts/api-publica-modulos.md).
 */
export { crearModuloDerivacion } from './derivacion.module.js';
export type { DependenciasDerivacion, ModuloDerivacion } from './derivacion.module.js';
export { crearConsultaAcceso } from './infrastructure/postgres-consulta-acceso.js';
export { crearConsultaDocumentos } from './infrastructure/postgres-consulta-documentos.js';
export type { Acceso, ConsultaAcceso } from './domain/acceso.js';
export { crearCompuertaExpediente } from './infrastructure/postgres-compuerta-expediente.js';
export type { CompuertaExpediente, EstadoParaActuar } from './domain/compuerta-expediente.js';
export { crearSeguimientoPublico } from './infrastructure/postgres-seguimiento.js';
export type {
  HechosDeArchivo,
  HechosDeDerivacion,
  SeguimientoPublico,
} from './domain/seguimiento.js';
