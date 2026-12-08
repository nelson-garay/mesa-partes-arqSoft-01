// T006 — El catálogo del historial admite las acciones de la derivación (research D12).
import { ACCIONES } from '../../../src/modules/historial/domain/evento.js';

test.each([
  'EXPEDIENTE_DERIVADO',
  'DERIVACION_RECIBIDA',
  'DERIVACION_DEVUELTA',
  'DOCUMENTO_DERIVACION_INCORPORADO',
])('ACCIONES contiene %s', (accion) => {
  expect(ACCIONES).toContain(accion);
});
