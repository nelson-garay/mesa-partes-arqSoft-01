// T031: la entidad Derivacion crea solo derivaciones válidas (FR-004, FR-006, FR-007, RN-03).
import { Derivacion } from '../../../src/modules/derivacion/domain/derivacion.js';
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
  MesaPartesNoDevuelveError,
  RecepcionNoConfirmadaError,
} from '../../../src/shared/errores.js';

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

// T087: confirmar la recepción (FR-011, H2-E3 a H2-E5).
describe('Derivacion.confirmarRecepcion', () => {
  const RECEPTOR = '0192f0c0-0000-7000-8000-0000000000a2';
  const EN = new Date('2026-03-03T14:00:00Z');
  const pendiente = () => Derivacion.crear(datos);
  const confirmar = (d: Derivacion, areaId = datos.areaDestinoId) =>
    d.confirmarRecepcion({ areaId, usuarioId: RECEPTOR, en: EN });

  it('el personal del área de destino la deja RECIBIDA con quién y cuándo', () => {
    const original = pendiente();
    const recibida = confirmar(original);
    expect(recibida).toMatchObject({
      id: original.id,
      estado: 'RECIBIDA',
      recibidaEn: EN,
      recibidaPor: RECEPTOR,
      cerradaEn: null,
      indicaciones: original.indicaciones,
    });
    // Los datos de la registrada no cambian: se obtiene otra instancia (FR-006).
    expect(original.estado).toBe('PENDIENTE_RECEPCION');
  });

  it('otra área no puede confirmarla (H2-E5)', () => {
    const error = (() => {
      try {
        confirmar(pendiente(), datos.responsable.areaId);
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(AccesoDenegadoError);
    expect((error as AccesoDenegadoError).codigo).toBe('NO_ES_AREA_DESTINO');
  });

  it.each(['RECIBIDA', 'DEVUELTA', 'DERIVADA'] as const)(
    'una derivación %s no se confirma otra vez y dice su estado (H2-E4)',
    (estado) => {
      const d = Derivacion.desde({ ...pendiente(), estado });
      expect(() => confirmar(d)).toThrow(DerivacionCambioEstadoError);
      try {
        confirmar(d);
      } catch (e) {
        expect((e as DerivacionCambioEstadoError).estadoActual).toBe(estado);
      }
    },
  );
});

// T109: derivar desde un área guarda de dónde viene y cierra la propia como DERIVADA (FR-018).
describe('Derivacion.crear desde un área', () => {
  it('guarda la derivación desde la que se deriva', () => {
    const d = Derivacion.crear({ ...datos, derivaDesdeId: '0192f0c0-0000-7000-8000-0000000000b9' });
    expect(d.derivaDesdeId).toBe('0192f0c0-0000-7000-8000-0000000000b9');
    expect(d.areaSugeridaId).toBeNull();
  });
});

describe('Derivacion.cerrarPorDerivacion', () => {
  const NUEVA = '0192f0c0-0000-7000-8000-0000000000b8';
  const USUARIO = '0192f0c0-0000-7000-8000-0000000000a2';
  const EN = new Date('2026-03-04T10:00:00Z');
  const recibida = () =>
    Derivacion.desde({
      ...Derivacion.crear(datos),
      estado: 'RECIBIDA',
      recibidaEn: new Date('2026-03-03T14:00:00Z'),
      recibidaPor: USUARIO,
    });
  const cerrar = (d: Derivacion, areaId = datos.areaDestinoId) =>
    d.cerrarPorDerivacion({ areaId, usuarioId: USUARIO, derivacionNuevaId: NUEVA, en: EN });

  it('queda DERIVADA con quién, cuándo y la derivación nueva, sin tocar lo demás', () => {
    const original = recibida();
    const cerrada = cerrar(original);
    expect(cerrada).toMatchObject({
      id: original.id,
      estado: 'DERIVADA',
      cerradaEn: EN,
      cerradaPor: USUARIO,
      cerradaPorDerivacionId: NUEVA,
      recibidaEn: original.recibidaEn,
      recibidaPor: USUARIO,
      indicaciones: original.indicaciones,
    });
    expect(original.estado).toBe('RECIBIDA');
  });

  it('solo la cierra el área de destino', () => {
    let error: unknown;
    try {
      cerrar(recibida(), datos.responsable.areaId);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AccesoDenegadoError);
    expect((error as AccesoDenegadoError).codigo).toBe('NO_ES_AREA_DESTINO');
  });

  it('pendiente de recepción pide confirmar antes (H3-E2)', () => {
    expect(() => cerrar(Derivacion.crear(datos))).toThrow(RecepcionNoConfirmadaError);
  });

  it.each(['DEVUELTA', 'DERIVADA'] as const)(
    'una derivación %s ya no se cierra y dice su estado',
    (estado) => {
      const d = Derivacion.desde({ ...recibida(), estado });
      expect(() => cerrar(d)).toThrow(DerivacionCambioEstadoError);
      try {
        cerrar(d);
      } catch (e) {
        expect((e as DerivacionCambioEstadoError).estadoActual).toBe(estado);
      }
    },
  );
});

// T130: devolver (FR-019 a FR-022, research D3 y D10).
describe('Derivacion.devolver', () => {
  const NUEVA = '0192f0c0-0000-7000-8000-0000000000b7';
  const OPERACION = '0192f0c0-0000-7000-8000-0000000000b6';
  const EN = new Date('2026-03-05T10:00:00Z');
  const DEL_AREA = {
    id: '0192f0c0-0000-7000-8000-0000000000a2',
    rol: 'USUARIO_AREA',
    areaId: datos.areaDestinoId,
  };
  const pendiente = () => Derivacion.crear(datos);
  const recibida = () =>
    Derivacion.desde({
      ...pendiente(),
      estado: 'RECIBIDA',
      recibidaEn: new Date('2026-03-03T14:00:00Z'),
      recibidaPor: DEL_AREA.id,
    });
  const devolver = (d: Derivacion, usuario = DEL_AREA, motivo = 'No nos corresponde.') =>
    d.devolver({ usuario, motivo, derivacionNuevaId: NUEVA, operacionId: OPERACION, en: EN });

  it.each([
    ['pendiente', pendiente],
    ['recibida', recibida],
  ])('una derivación %s queda DEVUELTA, sin tocar sus demás datos', (_n, crear) => {
    const original = crear();
    const { cerrada } = devolver(original);
    expect(cerrada).toMatchObject({
      id: original.id,
      estado: 'DEVUELTA',
      cerradaEn: EN,
      cerradaPor: DEL_AREA.id,
      cerradaPorDerivacionId: NUEVA,
      indicaciones: original.indicaciones,
      recibidaEn: original.recibidaEn,
      recibidaPor: original.recibidaPor,
    });
    expect(original.estado).not.toBe('DEVUELTA');
  });

  it('crea la inversa: del destino al origen, con la misma finalidad, el motivo y devuelveId', () => {
    const original = recibida();
    const { devolucion } = devolver(original, DEL_AREA, '  Equivocado.  ');
    expect(devolucion).toMatchObject({
      id: NUEVA,
      operacionId: OPERACION,
      expedienteId: original.expedienteId,
      expedienteCodigo: original.expedienteCodigo,
      areaOrigenId: original.areaDestinoId,
      areaDestinoId: original.areaOrigenId,
      responsableId: DEL_AREA.id,
      responsableRol: DEL_AREA.rol,
      finalidad: original.finalidad,
      esDevolucion: true,
      devuelveId: original.id,
      derivaDesdeId: null,
      areaSugeridaId: null,
      indicaciones: 'Equivocado.',
      estado: 'PENDIENTE_RECEPCION',
      recibidaEn: null,
      cerradaEn: null,
      creadaEn: EN,
    });
  });

  it('conserva la finalidad de conocimiento', () => {
    const d = Derivacion.crear({ ...datos, finalidad: 'CONOCIMIENTO' });
    expect(devolver(d).devolucion.finalidad).toBe('CONOCIMIENTO');
  });

  it.each(['', '   ', 'x'.repeat(2001)])('el motivo es obligatorio y de hasta 2000: %#', (m) => {
    expect(() => devolver(pendiente(), DEL_AREA, m)).toThrow(DatosInvalidosError);
  });

  it('admite un motivo de 2000 caracteres', () => {
    const { devolucion } = devolver(pendiente(), DEL_AREA, 'x'.repeat(2000));
    expect(devolucion.indicaciones).toHaveLength(2000);
  });

  it('otra área no devuelve (403 NO_ES_AREA_DESTINO)', () => {
    const otra = { ...DEL_AREA, areaId: datos.responsable.areaId, rol: 'USUARIO_AREA' };
    let error: unknown;
    try {
      devolver(pendiente(), otra);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AccesoDenegadoError);
    expect((error as AccesoDenegadoError).codigo).toBe('NO_ES_AREA_DESTINO');
  });

  it('Mesa de Partes no devuelve, ni siquiera siendo el área de destino (D10)', () => {
    const operador = {
      id: datos.responsable.id,
      rol: 'OPERADOR_MESA_PARTES',
      areaId: datos.areaDestinoId,
    };
    expect(() => devolver(recibida(), operador)).toThrow(MesaPartesNoDevuelveError);
  });

  it.each(['DEVUELTA', 'DERIVADA'] as const)(
    'una derivación %s ya no se devuelve y dice su estado',
    (estado) => {
      const d = Derivacion.desde({ ...recibida(), estado });
      expect(() => devolver(d)).toThrow(DerivacionCambioEstadoError);
      try {
        devolver(d);
      } catch (e) {
        expect((e as DerivacionCambioEstadoError).estadoActual).toBe(estado);
      }
    },
  );

  it('se puede devolver una devolución (sin límite, FR-022)', () => {
    const primera = devolver(recibida());
    const recibidaOtra = Derivacion.desde({
      ...primera.devolucion,
      estado: 'RECIBIDA',
      recibidaEn: EN,
      recibidaPor: datos.responsable.id,
    });
    const segunda = recibidaOtra.devolver({
      usuario: { id: 'u', rol: 'USUARIO_AREA', areaId: primera.devolucion.areaDestinoId },
      motivo: 'Otra vez.',
      derivacionNuevaId: '0192f0c0-0000-7000-8000-0000000000b5',
      operacionId: OPERACION,
      en: EN,
    });
    expect(segunda.devolucion.devuelveId).toBe(primera.devolucion.id);
    expect(segunda.devolucion.areaDestinoId).toBe(primera.devolucion.areaOrigenId);
  });
});
