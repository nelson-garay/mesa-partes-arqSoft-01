// T004 — Observacion.crear (FR-002; data-model.md › observacion.motivo, observacion.responsable_rol,
// observacion.numero): el motivo lleva de 1 a 2000 caracteres sin los espacios de los extremos.
import { Observacion } from '../../../src/modules/observaciones/domain/observacion.js';
import { DatosInvalidosError } from '../../../src/shared/errores.js';

const base = {
  id: '0192f0c0-0000-7000-8000-000000000001',
  expedienteId: '0192f0c0-0000-7000-8000-00000000e001',
  expedienteCodigo: 'EXP-2026-000001',
  numero: 1,
  areaId: '0192f0c0-0000-7000-8000-00000000a001',
  areaNombre: 'Secretaría Académica',
  responsableId: '0192f0c0-0000-7000-8000-00000000b001',
  responsableRol: 'USUARIO_AREA',
  envioId: null,
  claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc01',
  registradaEn: new Date('2026-12-14T15:00:00.000Z'),
};

describe('Observacion.crear', () => {
  it('guarda el motivo sin los espacios de los extremos', () => {
    expect(Observacion.crear({ ...base, motivo: '  Falte el DNI.  ' }).motivo).toBe(
      'Falte el DNI.',
    );
  });

  it('admite 1 y 2000 caracteres', () => {
    expect(() => Observacion.crear({ ...base, motivo: 'x' })).not.toThrow();
    expect(() => Observacion.crear({ ...base, motivo: 'x'.repeat(2000) })).not.toThrow();
  });

  it('el límite de 2000 se cuenta sin los espacios sobrantes de los extremos', () => {
    expect(() => Observacion.crear({ ...base, motivo: `  ${'x'.repeat(2000)}  ` })).not.toThrow();
  });

  it('rechaza 2001 caracteres', () => {
    expect(() => Observacion.crear({ ...base, motivo: 'x'.repeat(2001) })).toThrow(
      DatosInvalidosError,
    );
  });

  it.each(['', '   ', '\n\t '])('rechaza un motivo vacío o solo espacios: %j', (motivo) => {
    expect(() => Observacion.crear({ ...base, motivo })).toThrow(DatosInvalidosError);
  });

  it.each(['OPERADOR_MESA_PARTES', 'ADMINISTRADOR_SISTEMA', ''])(
    'solo observan USUARIO_AREA y DIRECCION_GENERAL: rechaza %j',
    (responsableRol) => {
      expect(() => Observacion.crear({ ...base, motivo: 'x', responsableRol })).toThrow(
        DatosInvalidosError,
      );
    },
  );

  it('DIRECCION_GENERAL es un rol válido', () => {
    expect(
      Observacion.crear({ ...base, motivo: 'x', responsableRol: 'DIRECCION_GENERAL' })
        .responsableRol,
    ).toBe('DIRECCION_GENERAL');
  });

  it.each([0, -1, 1.5])('el número va de 1 en adelante: rechaza %s', (numero) => {
    expect(() => Observacion.crear({ ...base, motivo: 'x', numero })).toThrow(DatosInvalidosError);
  });

  it('conserva sus datos y no se edita', () => {
    const o = Observacion.crear({
      ...base,
      motivo: 'x',
      envioId: '0192f0c0-0000-7000-8000-0000000e0001',
    });
    expect(o).toMatchObject({
      expedienteId: base.expedienteId,
      numero: 1,
      areaNombre: 'Secretaría Académica',
      envioId: '0192f0c0-0000-7000-8000-0000000e0001',
    });
    expect(Object.isFrozen(o)).toBe(true);
  });
});
