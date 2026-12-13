/**
 * API pública del módulo Recepción (contracts/api-publica-modulos.md). Es lo único que otros
 * módulos y src/main.ts pueden importar (dependency-cruiser › modulos-por-index).
 */
export { crearModuloRecepcion } from './recepcion.module.js';
export type { DependenciasRecepcion, ModuloRecepcion } from './recepcion.module.js';
// 007: aplicacion.ts la inyecta en Reportes (el informe PDF la imprime); Reportes no la importa.
export { INSTITUCION } from './recepcion.module.js';
export type { ResumenExpediente, ResumenParaBandeja } from './domain/expediente.repository.js';
export type { ExpedienteParaPersonal } from './application/consultar-expediente.use-case.js';
export type { AccesoDocumentos } from './domain/acceso-documentos.port.js';
export type {
  DocumentosExternos,
  FuentesDocumentosExternos,
} from './domain/documentos-externos.port.js';
export type { ArchivoSubido } from './presentation/subida.middleware.js';
export type { AntesDelPrimerArchivo } from './presentation/subida.middleware.js';
