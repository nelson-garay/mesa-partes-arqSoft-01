// T018 a T020 — Valores base de la derivación (data-model.md › derivacion.estado,
// derivacion.finalidad) y la regla de acceso por expediente (research D5).
import { calcularAcceso } from '../../../src/modules/derivacion/domain/acceso.js';
import {
  ESTADOS_DERIVACION,
  esVigente,
} from '../../../src/modules/derivacion/domain/estado-derivacion.js';
import { FINALIDADES } from '../../../src/modules/derivacion/domain/finalidad.js';

test('son cuatro estados y solo PENDIENTE_RECEPCION y RECIBIDA son vigentes', () => {
  expect(ESTADOS_DERIVACION).toEqual(['PENDIENTE_RECEPCION', 'RECIBIDA', 'DEVUELTA', 'DERIVADA']);
  expect(ESTADOS_DERIVACION.filter(esVigente)).toEqual(['PENDIENTE_RECEPCION', 'RECIBIDA']);
});

test('la finalidad es de atención o de conocimiento', () => {
  expect(FINALIDADES).toEqual(['ATENCION', 'CONOCIMIENTO']);
});

describe('calcularAcceso con las finalidades de las derivaciones vigentes del área', () => {
  test('sin ninguna, no ve nada', () => {
    expect(calcularAcceso([])).toEqual({
      datos: false,
      documentos: false,
      voucher: false,
      motivo: 'SIN_DERIVACION_VIGENTE',
    });
  });

  test('solo de conocimiento: datos y documentos, sin voucher', () => {
    expect(calcularAcceso(['CONOCIMIENTO'])).toEqual({
      datos: true,
      documentos: true,
      voucher: false,
      motivo: 'DERIVACION_VIGENTE',
    });
  });

  test.each([[['ATENCION'] as const], [['CONOCIMIENTO', 'ATENCION'] as const]])(
    'con una de atención (%p) también ve el voucher',
    (finalidades) => {
      expect(calcularAcceso(finalidades)).toMatchObject({ voucher: true, documentos: true });
    },
  );
});
