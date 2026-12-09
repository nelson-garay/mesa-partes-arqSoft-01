// T031: la entidad Derivacion crea solo derivaciones válidas (FR-004, FR-006, FR-007, RN-03).
import { Derivacion } from '../../../src/modules/derivacion/domain/derivacion.js';
import { AreaDestinoIgualOrigenError, DatosInvalidosError } from '../../../src/shared/errores.js';

const datos = {
  id: '0192f0c0-0000-7000-8000-0000000000b1',
  operacionId: '0192f0c0-0000-7000-8000-0000000000b2',
  expedienteId: '0192f0c0-0000-7000-8000-000000000001',
  expedienteCodigo: 'EXP-2026-000001',
  responsable: {
    id: '0192f0c0-0000-7000-8000-0000000000a1',
    rol: 'OPERADOR_MESA_PARTES',
    areaId: '0192f0c0-0000-7000-8000-0000000000c1',
  },
  areaDestinoId: '0192f0c0-0000-7000-8000-0000000000c2',
  indicaciones: 'Atender la solicitud.',
  finalidad: 'ATENCION' as const,
  creadaEn: new Date('2026-03-02T15:00:00Z'),
};

describe('Derivacion.crear', () => {
  it('nace PENDIENTE_RECEPCION, con el área del responsable como origen', () => {
    const d = Derivacion.crear(datos);
    expect(d).toMatchObject({
      estado: 'PENDIENTE_RECEPCION',
      areaOrigenId: datos.responsable.areaId,
      areaDestinoId: datos.areaDestinoId,
      finalidad: 'ATENCION',
      esDevolucion: false,
      devuelveId: null,
      derivaDesdeId: null,
      areaSugeridaId: null,
    });
  });

  it('guarda el área sugerida cuando se indica', () => {
    expect(Derivacion.crear({ ...datos, areaSugeridaId: datos.areaDestinoId }).areaSugeridaId).toBe(
      datos.areaDestinoId,
    );
  });

  it('recorta las indicaciones y admite hasta 2000 caracteres', () => {
    expect(Derivacion.crear({ ...datos, indicaciones: '  Revisar.  ' }).indicaciones).toBe(
      'Revisar.',
    );
    expect(
      Derivacion.crear({ ...datos, indicaciones: 'a'.repeat(2000) }).indicaciones,
    ).toHaveLength(2000);
  });

  it.each(['', '    ', 'a'.repeat(2001)])('rechaza unas indicaciones no válidas (%#)', (texto) => {
    expect(() => Derivacion.crear({ ...datos, indicaciones: texto })).toThrow(DatosInvalidosError);
  });

  it('el destino debe ser distinto del origen', () => {
    expect(() => Derivacion.crear({ ...datos, areaDestinoId: datos.responsable.areaId })).toThrow(
      AreaDestinoIgualOrigenError,
    );
  });

  it.each(['ATENCION', 'CONOCIMIENTO'] as const)('admite la finalidad %s', (finalidad) => {
    expect(Derivacion.crear({ ...datos, finalidad }).finalidad).toBe(finalidad);
  });

  it('rechaza una finalidad desconocida', () => {
    expect(() => Derivacion.crear({ ...datos, finalidad: 'OTRA' as never })).toThrow(
      DatosInvalidosError,
    );
  });
});
