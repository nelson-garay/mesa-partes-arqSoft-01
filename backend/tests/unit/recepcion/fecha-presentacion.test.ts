// T028 — Fecha de presentación (FR-015, research D9; data-model.md › expediente.fecha_presentacion,
// expediente.regla_fecha_presentacion). Horas en America/Lima (UTC−5, sin horario de verano).
import type { CalendarioInstitucional } from '../../../src/modules/recepcion/domain/calendario.port.js';
import { CalculadoraFechaPresentacion } from '../../../src/modules/recepcion/domain/fecha-presentacion.js';

const calendario: CalendarioInstitucional = {
  horario: { dias: [1, 2, 3, 4, 5], inicio: '08:00', fin: '16:00' },
  // Martes 8 y miércoles 9 de diciembre de 2026 (feriados de prueba) y el viernes 25: no hábiles.
  esNoHabil: (fecha) => ['2026-12-08', '2026-12-09', '2026-12-25'].includes(fecha),
};
/** Hora local de Lima → instante. */
const lima = (fechaHora: string) => new Date(`${fechaHora}:00-05:00`);

describe('modo MISMA_FECHA (valor inicial, pendiente de D-01)', () => {
  const c = new CalculadoraFechaPresentacion('MISMA_FECHA', calendario);
  test('siempre la fecha de recepción en Lima, a cualquier hora y día', () => {
    expect(c.calcular(lima('2026-12-05T23:00'), 'VIRTUAL')).toEqual({
      fecha: '2026-12-05',
      regla: 'MISMA_FECHA',
    });
    // 23:30 en Lima ya es el día siguiente en UTC: cuenta la fecha de Lima.
    expect(c.calcular(lima('2026-12-02T23:30'), 'VIRTUAL').fecha).toBe('2026-12-02');
  });
});

describe('modo SIGUIENTE_DIA_HABIL', () => {
  const c = new CalculadoraFechaPresentacion('SIGUIENTE_DIA_HABIL', calendario);
  const fecha = (fechaHora: string) => c.calcular(lima(fechaHora), 'VIRTUAL').fecha;

  test('15:59 de un día hábil: el mismo día', () => {
    expect(fecha('2026-12-02T15:59')).toBe('2026-12-02');
  });
  test('16:00 (fin del horario, excluido): el siguiente día hábil', () => {
    expect(fecha('2026-12-02T16:00')).toBe('2026-12-03');
  });
  test('viernes 23:00 → lunes', () => {
    expect(fecha('2026-12-04T23:00')).toBe('2026-12-07');
  });
  test('sábado → lunes', () => {
    expect(fecha('2026-12-05T10:00')).toBe('2026-12-07');
  });
  test('feriados (martes 8 y miércoles 9) tras el cierre del lunes → jueves 10', () => {
    expect(fecha('2026-12-07T18:00')).toBe('2026-12-10');
  });
  test('feriado seguido de fin de semana: viernes 25 → lunes 28', () => {
    expect(fecha('2026-12-25T09:00')).toBe('2026-12-28');
  });
  test('antes de la apertura de un día hábil: ese mismo día (primer momento de atención)', () => {
    expect(fecha('2026-12-02T07:30')).toBe('2026-12-02');
  });
  test('guarda la regla aplicada', () => {
    expect(c.calcular(lima('2026-12-05T10:00'), 'VIRTUAL').regla).toBe('SIGUIENTE_DIA_HABIL');
  });
  test('el canal presencial siempre usa la fecha de recepción', () => {
    expect(c.calcular(lima('2026-12-05T10:00'), 'PRESENCIAL')).toEqual({
      fecha: '2026-12-05',
      regla: 'MISMA_FECHA',
    });
  });
});
