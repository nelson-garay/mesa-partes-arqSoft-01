// T027 — Código del expediente (FR-013, research D4; data-model.md › expediente.codigo,
// expediente.anio, expediente.correlativo).
import {
  formatearCodigo,
  formatoCodigoValido,
} from '../../../src/modules/recepcion/domain/codigo-expediente.js';
import { anioEnLima } from '../../../src/modules/recepcion/domain/fecha-presentacion.js';

describe('código del expediente', () => {
  test('EXP-{AAAA}-{NNNNNN} con 2026 y 123 da EXP-2026-000123', () => {
    expect(formatearCodigo('EXP-{AAAA}-{NNNNNN}', 2026, 123)).toBe('EXP-2026-000123');
  });

  test('otros formatos: tantas posiciones como N', () => {
    expect(formatearCodigo('MP{AAAA}/{NNNN}', 2026, 7)).toBe('MP2026/0007');
    expect(formatearCodigo('{NNN}-{AAAA}', 2027, 45)).toBe('045-2027');
  });

  test('un número que excede las posiciones se muestra completo', () => {
    expect(formatearCodigo('EXP-{AAAA}-{NNN}', 2026, 12_345)).toBe('EXP-2026-12345');
  });

  test('el formato debe tener {AAAA} y {N…} una vez cada uno', () => {
    expect(formatoCodigoValido('EXP-{AAAA}-{NNNNNN}')).toBe(true);
    expect(formatoCodigoValido('EXP-{NNNNNN}')).toBe(false);
    expect(formatoCodigoValido('EXP-{AAAA}')).toBe(false);
    expect(formatoCodigoValido('{AAAA}{AAAA}-{NN}')).toBe(false);
  });

  test('el año es el de America/Lima: el 31-12 a las 23:30 en Lima sigue siendo ese año', () => {
    // 2026-12-31 23:30 en Lima = 2027-01-01 04:30 UTC
    expect(anioEnLima(new Date('2027-01-01T04:30:00Z'))).toBe(2026);
    expect(anioEnLima(new Date('2027-01-01T05:00:00Z'))).toBe(2027);
  });
});
