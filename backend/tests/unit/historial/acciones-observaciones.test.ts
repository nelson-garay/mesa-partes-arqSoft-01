// T006 — El catálogo del historial admite las cinco acciones de la 004 (ADR-030): sin migración,
// con entidad EXPEDIENTE, y el detalle no usa claves prohibidas (ni la clave de consulta).
import {
  ACCIONES,
  validarNuevoEvento,
  type AccionEvento,
  type NuevoEvento,
} from '../../../src/modules/historial/domain/evento.js';

const NUEVAS: AccionEvento[] = [
  'OBSERVACION_REGISTRADA',
  'SUBSANACION_RECIBIDA',
  'DOCUMENTO_SUBSANACION_INCORPORADO',
  'DOCUMENTO_SUBSANACION_REEMPLAZADO',
  'DOCUMENTO_SUBSANACION_DESCARGADO',
];

const evento = (accion: AccionEvento, detalle: Record<string, unknown> = {}): NuevoEvento => ({
  actor: { tipo: 'ADMINISTRADO', nombreUsuario: 'DNI 45678912' },
  accion,
  entidad: {
    tipo: 'EXPEDIENTE',
    id: '0192f0c0-0000-7000-8000-00000000e001',
    etiqueta: 'EXP-2026-000001',
  },
  detalle,
});

test.each(NUEVAS)('ACCIONES contiene %s', (accion) => {
  expect(ACCIONES).toContain(accion);
});

test('no hay acciones repetidas en el catálogo', () => {
  expect(new Set(ACCIONES).size).toBe(ACCIONES.length);
});

test.each(NUEVAS)('validarNuevoEvento acepta %s sobre un EXPEDIENTE', (accion) => {
  expect(() =>
    validarNuevoEvento(evento(accion, { observacionId: 'o1', numero: 1 })),
  ).not.toThrow();
});

test('OBSERVACION_REGISTRADA admite el motivo y el indicador del aviso en el detalle', () => {
  expect(() =>
    validarNuevoEvento(
      evento('OBSERVACION_REGISTRADA', {
        observacionId: 'o1',
        numero: 1,
        areaId: 'a1',
        motivo: 'Falta el DNI.',
        aviso: true,
      }),
    ),
  ).not.toThrow();
});

test.each(['claveConsulta', 'clave_consulta', 'token', 'password', 'hash'])(
  'el detalle rechaza la clave prohibida «%s»',
  (clave) => {
    expect(() =>
      validarNuevoEvento(evento('SUBSANACION_RECIBIDA', { [clave]: 'secreto' })),
    ).toThrow();
  },
);
