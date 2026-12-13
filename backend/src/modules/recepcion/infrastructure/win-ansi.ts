/**
 * Reexportación (007, T056): `win-ansi` pasó a `shared/pdf/` para que Reportes lo use sin importar de
 * Recepción. Se conserva esta ruta para no tocar `cargo-pdf.ts` ni la prueba de Recepción.
 */
export * from '../../../shared/pdf/win-ansi.js';
