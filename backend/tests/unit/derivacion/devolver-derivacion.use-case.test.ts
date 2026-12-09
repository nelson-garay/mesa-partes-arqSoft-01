// T131: devolver una derivación (FR-019 a FR-022, H4-E1 a E4, research D2, D3 y D16) y volver a
// derivar una devolución recibida (FR-018, H4-E3). Los dobles guardan en memoria; la transacción y
// la concurrencia reales se prueban contra Postgres (integration/derivacion/devolucion.test.ts).
import { DerivarExpedienteUseCase } from '../../../src/modules/derivacion/application/derivar-expediente.use-case.js';
import { DevolverDerivacionUseCase } from '../../../src/modules/derivacion/application/devolver-derivacion.use-case.js';
import { PrepararDerivacionUseCase } from '../../../src/modules/derivacion/application/preparar-derivacion.use-case.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import {
  AccesoDenegadoError,
  AreaInactivaError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
  MesaPartesNoDevuelveError,
  NoEncontradoError,
} from '../../../src/shared/errores.js';
import {
  ADMINISTRATIVO,
  armarPuertos,
  derivacionRegistrada,
  DIRECCION,
  DIRECTOR,
  EXPEDIENTE,
  INACTIVA,
  MESA,
  OPERADOR,
  reloj,
  SECRETARIA,
  SECRETARIO,
  UNIDAD,
  uow,
} from './dobles.js';

const CLAVE = '0192f0c0-0000-7000-8000-00000000dd01';
const ORIGINAL = '0192f0c0-0000-7000-8000-0000000000b1';
const RECIBIO = '0192f0c0-0000-7000-8000-0000000000a9';
const POLITICA = {
  conocimientoConfirma: true,
  conocimientoDeriva: false,
  atencionSimultanea: false,
  clasesComunicacion: ['OFICIO', 'DOCUMENTO_EXTERNO'],
  exigeDocumentosCompletos: false,
};

/** Mesa de Partes derivó a Secretaría (la original); `extra` ajusta esa derivación. */
const armar = (extra: Parameters<typeof derivacionRegistrada>[0] = { id: ORIGINAL }) => {
  const p = armarPuertos({ derivadoEn: new Date('2026-03-02T15:00:00Z') });
  p.derivaciones.push(derivacionRegistrada(extra));
  const caso = new DevolverDerivacionUseCase({ ...p, uow, reloj });
  return { ...p, caso };
};
const recibida = {
  id: ORIGINAL,
  estado: 'RECIBIDA' as const,
  recibidaEn: new Date('2026-03-03T09:00:00Z'),
  recibidaPor: RECIBIO,
};
const orden = (extra: Record<string, unknown> = {}) => ({
  derivacionId: ORIGINAL,
  usuario: SECRETARIO,
  claveIdempotencia: CLAVE,
  motivo: 'No corresponde a Secretaría.',
  ...extra,
});

describe('DevolverDerivacionUseCase', () => {
  it.each([
    ['pendiente', { id: ORIGINAL }],
    ['recibida', recibida],
  ])(
    'una derivación %s se cierra DEVUELTA y crea la inversa, en un solo paso',
    async (_n, extra) => {
      const { caso, derivaciones, operaciones, eventos, pasos } = armar(extra);
      const r = await caso.ejecutar(orden());
      expect(r.repetida).toBe(false);
      const inversa = derivaciones.find((d) => d.id !== ORIGINAL)!;
      expect(inversa).toMatchObject({
        areaOrigenId: SECRETARIA,
        areaDestinoId: MESA,
        esDevolucion: true,
        devuelveId: ORIGINAL,
        finalidad: 'ATENCION',
        indicaciones: 'No corresponde a Secretaría.',
        estado: 'PENDIENTE_RECEPCION',
        responsableId: SECRETARIO.id,
      });
      expect(derivaciones.find((d) => d.id === ORIGINAL)).toMatchObject({
        estado: 'DEVUELTA',
        cerradaPor: SECRETARIO.id,
        cerradaEn: reloj.ahora(),
        cerradaPorDerivacionId: inversa.id,
        indicaciones: 'Atender.',
      });
      expect(operaciones).toMatchObject([
        { tipo: 'DEVOLUCION', usuarioId: SECRETARIO.id, claveIdempotencia: CLAVE },
      ]);
      expect(inversa.operacionId).toBe(operaciones[0]!.id);
      // Orden: bloqueo, área de origen activa, nueva, cierre condicional. No toca el expediente.
      expect(pasos).toEqual([
        'bloquear',
        'bloquearAreas',
        'insertar',
        `cambiarEstado:${(extra as { estado?: string }).estado ?? 'PENDIENTE_RECEPCION'}->DEVUELTA`,
      ]);
      expect(r.derivaciones).toHaveLength(1);
      expect(r.derivaciones[0]).toMatchObject({ id: inversa.id, esDevolucion: true });
      expect(r.cerrada).toMatchObject({ id: ORIGINAL, estado: 'DEVUELTA' });
      expect(eventos).toMatchObject([
        {
          accion: 'DERIVACION_DEVUELTA',
          entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE, etiqueta: 'EXP-2026-000001' },
          detalle: {
            derivacionId: ORIGINAL,
            devolucionId: inversa.id,
            motivo: 'No corresponde a Secretaría.',
          },
        },
      ]);
    },
  );

  it('el motivo es obligatorio: sin él no se registra nada', async () => {
    const { caso, derivaciones, eventos, operaciones } = armar();
    await expect(caso.ejecutar(orden({ motivo: '   ' }))).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(derivaciones).toHaveLength(1);
    expect(derivaciones[0]!.estado).toBe('PENDIENTE_RECEPCION');
    expect(eventos).toHaveLength(0);
    expect(operaciones).toHaveLength(0);
  });

  it('una devolución que llega a un área también se puede devolver, sin límite (FR-022)', async () => {
    const { caso, derivaciones } = armar({
      id: ORIGINAL,
      areaOrigenId: SECRETARIA,
      areaDestinoId: DIRECCION,
      estado: 'RECIBIDA',
      recibidaEn: reloj.ahora(),
      recibidaPor: RECIBIO,
    });
    // Dirección devuelve a Secretaría; Secretaría la devuelve a Dirección; y otra vez.
    let actual = ORIGINAL;
    let usuario: typeof DIRECTOR | typeof SECRETARIO = DIRECTOR;
    for (let n = 0; n < 3; n++) {
      const r = await caso.ejecutar({
        ...orden({ claveIdempotencia: `0192f0c0-0000-7000-8000-00000000ee0${n}` }),
        derivacionId: actual,
        usuario,
        motivo: `Vuelta ${n}`,
      });
      actual = r.derivaciones[0]!.id;
      usuario = usuario === DIRECTOR ? SECRETARIO : DIRECTOR;
    }
    expect(derivaciones.filter((d) => d.esDevolucion)).toHaveLength(3);
    expect(derivaciones.filter((d) => d.estado === 'DEVUELTA')).toHaveLength(3);
  });

  it('no se devuelve a un área desactivada y no queda nada (D16)', async () => {
    const { caso, derivaciones, eventos, operaciones } = armar({
      id: ORIGINAL,
      areaOrigenId: INACTIVA,
    });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(AreaInactivaError);
    expect(derivaciones).toHaveLength(1);
    expect(derivaciones[0]!.estado).toBe('PENDIENTE_RECEPCION');
    expect(eventos).toHaveLength(0);
    expect(operaciones).toHaveLength(0);
  });

  it('Mesa de Partes no devuelve (409) aunque sea el área de destino', async () => {
    const { caso, derivaciones } = armar({
      id: ORIGINAL,
      areaDestinoId: MESA,
      areaOrigenId: UNIDAD,
    });
    await expect(caso.ejecutar(orden({ usuario: OPERADOR }))).rejects.toBeInstanceOf(
      MesaPartesNoDevuelveError,
    );
    expect(derivaciones[0]!.estado).toBe('PENDIENTE_RECEPCION');
  });

  it('otra área no devuelve: 403 y ACCESO_DENEGADO, sin cambios', async () => {
    const { caso, derivaciones, eventos } = armar();
    await expect(caso.ejecutar(orden({ usuario: ADMINISTRATIVO }))).rejects.toBeInstanceOf(
      AccesoDenegadoError,
    );
    expect(derivaciones).toHaveLength(1);
    expect(derivaciones[0]!.estado).toBe('PENDIENTE_RECEPCION');
    expect(eventos).toMatchObject([
      {
        accion: 'ACCESO_DENEGADO',
        detalle: { motivo: 'NO_ES_AREA_DESTINO', derivacionId: ORIGINAL },
      },
    ]);
  });

  it('una derivación que no existe es 404', async () => {
    const { caso } = armar();
    await expect(
      caso.ejecutar(orden({ derivacionId: '0192f0c0-0000-7000-8000-00000000ffff' })),
    ).rejects.toBeInstanceOf(NoEncontradoError);
  });

  it.each(['DEVUELTA', 'DERIVADA'] as const)(
    'una derivación ya %s: 409 con el estado actual y sin registros',
    async (estado) => {
      const { caso, derivaciones, eventos } = armar({
        ...recibida,
        estado,
        cerradaEn: reloj.ahora(),
        cerradaPor: RECIBIO,
        cerradaPorDerivacionId: '0192f0c0-0000-7000-8000-0000000000b9',
      });
      const error = await caso.ejecutar(orden()).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DerivacionCambioEstadoError);
      expect((error as DerivacionCambioEstadoError).estadoActual).toBe(estado);
      expect(derivaciones).toHaveLength(1);
      expect(eventos).toHaveLength(0);
    },
  );

  it('si el cierre condicional pierde la carrera: 409 con el estado que ganó (D2)', async () => {
    const { caso, competidor } = armar();
    competidor.estado = 'RECIBIDA';
    const error = await caso.ejecutar(orden()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DerivacionCambioEstadoError);
    expect((error as DerivacionCambioEstadoError).estadoActual).toBe('RECIBIDA');
  });

  it('la misma Idempotency-Key devuelve lo registrado sin devolver dos veces', async () => {
    const { caso, derivaciones, eventos } = armar();
    const primera = await caso.ejecutar(orden());
    const segunda = await caso.ejecutar(orden());
    expect(segunda.repetida).toBe(true);
    expect(segunda.operacionId).toBe(primera.operacionId);
    expect(segunda.derivaciones.map((d) => d.id)).toEqual(primera.derivaciones.map((d) => d.id));
    expect(segunda.cerrada).toMatchObject({ id: ORIGINAL, estado: 'DEVUELTA' });
    expect(derivaciones).toHaveLength(2);
    expect(eventos).toHaveLength(1);
  });

  it('la clave de otra operación no sirve para devolver otra derivación', async () => {
    const { caso, derivaciones } = armar();
    await caso.ejecutar(orden());
    const otra = derivacionRegistrada({ id: '0192f0c0-0000-7000-8000-0000000000b3' });
    derivaciones.push(otra);
    await expect(caso.ejecutar(orden({ derivacionId: otra.id }))).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(derivaciones.find((d) => d.id === otra.id)!.estado).toBe('PENDIENTE_RECEPCION');
  });
});

// Volver a derivar una devolución recibida en Mesa de Partes (FR-018, H4-E3).
describe('derivar una devolución recibida', () => {
  const DEVOLUCION = '0192f0c0-0000-7000-8000-0000000000b4';
  const armarMesa = (
    extra: Partial<Parameters<typeof derivacionRegistrada>[0]> = {},
    reglas: ConstructorParameters<typeof PoliticaDerivacion>[0] = {
      conocimientoDeriva: false,
      atencionSimultanea: false,
    },
  ) => {
    const p = armarPuertos({
      derivadoEn: new Date('2026-03-02T15:00:00Z'),
      revisadoEn: reloj.ahora(),
    });
    p.derivaciones.push(
      derivacionRegistrada({
        id: DEVOLUCION,
        areaOrigenId: SECRETARIA,
        areaDestinoId: MESA,
        esDevolucion: true,
        devuelveId: ORIGINAL,
        estado: 'RECIBIDA',
        recibidaEn: reloj.ahora(),
        recibidaPor: OPERADOR.id,
        ...extra,
      }),
    );
    const caso = new DerivarExpedienteUseCase({
      ...p,
      politica: new PoliticaDerivacion(reglas),
      configuracion: POLITICA,
      uow,
      reloj,
    });
    return { ...p, caso };
  };
  const deMesa = (extra: Record<string, unknown> = {}) => ({
    expedienteId: EXPEDIENTE,
    usuario: OPERADOR,
    claveIdempotencia: CLAVE,
    desdeDerivacionId: DEVOLUCION,
    destinos: [{ areaId: UNIDAD, finalidad: 'ATENCION' as const, indicaciones: 'Esta vez, aquí.' }],
    ...extra,
  });

  it('la cierra como DERIVADA y crea la nueva, sin repetir revisión ni marca de derivado', async () => {
    const { caso, derivaciones, pasos } = armarMesa();
    const r = await caso.ejecutar(deMesa());
    const nueva = derivaciones.find((d) => d.id !== DEVOLUCION)!;
    expect(nueva).toMatchObject({
      areaOrigenId: MESA,
      areaDestinoId: UNIDAD,
      derivaDesdeId: DEVOLUCION,
      esDevolucion: false,
    });
    expect(derivaciones.find((d) => d.id === DEVOLUCION)).toMatchObject({
      estado: 'DERIVADA',
      cerradaPorDerivacionId: nueva.id,
    });
    expect(r.cerrada).toMatchObject({ id: DEVOLUCION, estado: 'DERIVADA' });
    expect(pasos).toEqual([
      'bloquear',
      'bloquearAreas',
      'insertar',
      'cambiarEstado:RECIBIDA->DERIVADA',
    ]);
  });

  it.each(['ATENCION', 'CONOCIMIENTO'] as const)(
    'la cierra como DERIVADA cualquiera que sea la finalidad de la devolución (%s)',
    async (finalidad) => {
      const { caso, derivaciones } = armarMesa({ finalidad });
      await caso.ejecutar(deMesa());
      expect(derivaciones.find((d) => d.id === DEVOLUCION)!.estado).toBe('DERIVADA');
    },
  );

  it('la cierra aunque se derive solo para conocimiento (FR-018, Mesa de Partes)', async () => {
    const { caso, derivaciones } = armarMesa();
    await caso.ejecutar(
      deMesa({
        destinos: [{ areaId: UNIDAD, finalidad: 'CONOCIMIENTO', indicaciones: 'Para su nota.' }],
      }),
    );
    expect(derivaciones.find((d) => d.id === DEVOLUCION)!.estado).toBe('DERIVADA');
  });

  it('pendiente de recepción: RECEPCION_NO_CONFIRMADA y nada cambia', async () => {
    const { caso, derivaciones } = armarMesa({
      estado: 'PENDIENTE_RECEPCION',
      recibidaEn: null,
      recibidaPor: null,
    });
    await expect(caso.ejecutar(deMesa())).rejects.toMatchObject({
      codigo: 'RECEPCION_NO_CONFIRMADA',
    });
    expect(derivaciones).toHaveLength(1);
  });

  it('Mesa de Partes solo vuelve a derivar devoluciones: una derivación común es 403', async () => {
    const { caso, derivaciones, eventos } = armarMesa({ esDevolucion: false, devuelveId: null });
    await expect(caso.ejecutar(deMesa())).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(derivaciones).toHaveLength(1);
    expect(eventos).toMatchObject([
      { accion: 'ACCESO_DENEGADO', detalle: { motivo: 'SIN_PERMISO_DERIVAR' } },
    ]);
  });

  it('sin indicar la devolución, el expediente ya derivado sigue siendo 409 (H1-E6)', async () => {
    const { caso } = armarMesa();
    await expect(caso.ejecutar(deMesa({ desdeDerivacionId: undefined }))).rejects.toMatchObject({
      codigo: 'EXPEDIENTE_YA_DERIVADO',
    });
  });

  it('un destino desactivado se rechaza', async () => {
    const { caso, derivaciones } = armarMesa();
    await expect(
      caso.ejecutar(
        deMesa({ destinos: [{ areaId: INACTIVA, finalidad: 'ATENCION', indicaciones: 'x' }] }),
      ),
    ).rejects.toBeInstanceOf(AreaInactivaError);
    expect(derivaciones).toHaveLength(1);
  });

  it('un área que recibe una devolución la deriva con las reglas comunes (FR-016)', async () => {
    const p = armarPuertos({ derivadoEn: reloj.ahora() });
    p.derivaciones.push(
      derivacionRegistrada({
        id: DEVOLUCION,
        areaOrigenId: DIRECCION,
        areaDestinoId: SECRETARIA,
        esDevolucion: true,
        devuelveId: ORIGINAL,
        finalidad: 'CONOCIMIENTO',
        estado: 'RECIBIDA',
        recibidaEn: reloj.ahora(),
        recibidaPor: SECRETARIO.id,
      }),
    );
    const caso = new DerivarExpedienteUseCase({
      ...p,
      politica: new PoliticaDerivacion(),
      configuracion: POLITICA,
      uow,
      reloj,
    });
    await expect(
      caso.ejecutar(deMesa({ usuario: SECRETARIO, desdeDerivacionId: DEVOLUCION })),
    ).rejects.toMatchObject({ codigo: 'SIN_PERMISO_DERIVAR' });
  });
});

describe('PrepararDerivacionUseCase con una devolución', () => {
  const DEVOLUCION = '0192f0c0-0000-7000-8000-0000000000b4';
  const armarPrep = (extra: Parameters<typeof derivacionRegistrada>[0] | null) => {
    const p = armarPuertos({ derivadoEn: reloj.ahora(), revisadoEn: reloj.ahora() });
    if (extra) p.derivaciones.push(derivacionRegistrada(extra));
    const caso = new PrepararDerivacionUseCase({ ...p, politica: new PoliticaDerivacion() });
    return caso.ejecutar(EXPEDIENTE, OPERADOR);
  };
  const devolucion = (extra: Record<string, unknown> = {}) => ({
    id: DEVOLUCION,
    areaOrigenId: SECRETARIA,
    areaDestinoId: MESA,
    esDevolucion: true,
    devuelveId: ORIGINAL,
    estado: 'RECIBIDA' as const,
    recibidaEn: reloj.ahora(),
    recibidaPor: OPERADOR.id,
    ...extra,
  });

  it('con la devolución recibida, Mesa de Partes puede derivar y se sugiere otra vez el área', async () => {
    const r = await armarPrep(devolucion());
    expect(r).toMatchObject({
      puedeDerivar: true,
      motivoNoPuede: null,
      desdeDerivacionId: DEVOLUCION,
      esIngreso: false,
      revisionPendiente: false,
      areaSugerida: { id: SECRETARIA, nombre: 'Secretaría Académica' },
    });
  });

  it('con la devolución pendiente pide confirmarla antes', async () => {
    const r = await armarPrep(
      devolucion({ estado: 'PENDIENTE_RECEPCION', recibidaEn: null, recibidaPor: null }),
    );
    expect(r).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'RECEPCION_NO_CONFIRMADA',
      desdeDerivacionId: null,
    });
  });

  it('sin devolución vigente, el expediente derivado sigue sin poder derivarse', async () => {
    expect(await armarPrep(null)).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'EXPEDIENTE_YA_DERIVADO',
    });
    expect(
      await armarPrep(
        devolucion({
          estado: 'DERIVADA',
          cerradaEn: reloj.ahora(),
          cerradaPor: OPERADOR.id,
          cerradaPorDerivacionId: ORIGINAL,
        }),
      ),
    ).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'EXPEDIENTE_YA_DERIVADO',
    });
  });
});

describe('bandeja de Mesa de Partes (FR-010)', () => {
  it('incluye las devoluciones recibidas, también las de conocimiento', async () => {
    const { pendienteEnBandeja } =
      await import('../../../src/modules/derivacion/domain/derivacion.js');
    const devolucion = {
      estado: 'RECIBIDA' as const,
      finalidad: 'CONOCIMIENTO' as const,
      esDevolucion: true,
    };
    expect(pendienteEnBandeja(devolucion, true, true)).toBe(true);
    expect(pendienteEnBandeja(devolucion, true, false)).toBe(false);
    expect(pendienteEnBandeja({ ...devolucion, esDevolucion: false }, true, true)).toBe(false);
    expect(pendienteEnBandeja({ ...devolucion, estado: 'DERIVADA' }, true, true)).toBe(false);
  });
});
