// T002 — El catálogo del historial admite las acciones de la 005 (research D7) y
// `validarNuevoEvento` las acepta, incluida SEGUIMIENTO_DENEGADO con entidad EXPEDIENTE sin id.
import { ACCIONES, validarNuevoEvento } from '../../../src/modules/historial/domain/evento.js';
import type { AccionEvento } from '../../../src/modules/historial/domain/evento.js';

const NUEVAS: AccionEvento[] = [
  'RESPUESTA_REGISTRADA',
  'DOCUMENTO_RESPUESTA_INCORPORADO',
  'CONFORMIDAD_VOUCHER_REGISTRADA',
  'EXPEDIENTE_ARCHIVADO',
  'SEGUIMIENTO_CONSULTADO',
  'DOCUMENTO_RESPUESTA_DESCARGADO',
  'SEGUIMIENTO_DENEGADO',
  'SEGUIMIENTO_BLOQUEADO',
];

test.each(NUEVAS)('ACCIONES contiene %s', (accion) => {
  expect(ACCIONES).toContain(accion);
});

test.each(NUEVAS)('validarNuevoEvento acepta %s con entidad EXPEDIENTE sin id', (accion) => {
  expect(() =>
    validarNuevoEvento({
      actor: { tipo: 'ANONIMO', nombreUsuario: 'consulta-publica' },
      accion,
      entidad: { tipo: 'EXPEDIENTE' },
      detalle: { motivo: 'prueba' },
    }),
  ).not.toThrow();
});

test('SEGUIMIENTO_DENEGADO se acepta con actor SISTEMA y entidad EXPEDIENTE sin id', () => {
  expect(() =>
    validarNuevoEvento({
      actor: { tipo: 'SISTEMA' },
      accion: 'SEGUIMIENTO_DENEGADO',
      entidad: { tipo: 'EXPEDIENTE' },
      detalle: {},
    }),
  ).not.toThrow();
});
