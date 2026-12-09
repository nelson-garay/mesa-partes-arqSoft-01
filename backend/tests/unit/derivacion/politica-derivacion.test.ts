// T032: quién puede derivar el ingreso y con qué destinos (FR-001, FR-007, H1-E6). Incluye la
// situación del expediente (T063). US5 relajará la regla de un solo destino. RN-04 (no derivar un
// expediente archivado) no se prueba: se pospone a la 005 (FR-007).
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import { SituacionExpediente } from '../../../src/modules/derivacion/domain/situacion-expediente.js';
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  DerivacionMultipleNoPermitidaError,
  ExpedienteYaDerivadoError,
} from '../../../src/shared/errores.js';

const MESA = '0192f0c0-0000-7000-8000-0000000000c1';
const SECRETARIA = '0192f0c0-0000-7000-8000-0000000000c2';
const UNIDAD = '0192f0c0-0000-7000-8000-0000000000c3';
const operador = { rol: 'OPERADOR_MESA_PARTES', areaId: MESA };

const politica = new PoliticaDerivacion();
const sinDerivar = { derivadoEn: null };
const derivado = { derivadoEn: new Date('2026-03-02T15:00:00Z') };

describe('PoliticaDerivacion en el ingreso', () => {
  it('el Operador de Mesa de Partes puede derivar un ingreso sin derivar', () => {
    expect(politica.motivoNoPuedeDerivar(operador, sinDerivar)).toBeNull();
    expect(() => politica.exigirDerivarIngreso(operador, sinDerivar, [SECRETARIA])).not.toThrow();
  });

  it.each(['ADMINISTRADOR_SISTEMA', 'USUARIO_AREA', 'DIRECCION_GENERAL'])(
    'el rol %s no deriva el ingreso',
    (rol) => {
      const usuario = { rol, areaId: SECRETARIA };
      expect(politica.motivoNoPuedeDerivar(usuario, sinDerivar)).toBe('SIN_PERMISO_DERIVAR');
      let error: unknown;
      try {
        politica.exigirDerivarIngreso(usuario, sinDerivar, [UNIDAD]);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(AccesoDenegadoError);
      expect(error).toMatchObject({ codigo: 'SIN_PERMISO_DERIVAR' });
    },
  );

  it('un ingreso ya derivado responde EXPEDIENTE_YA_DERIVADO', () => {
    expect(politica.motivoNoPuedeDerivar(operador, derivado)).toBe('EXPEDIENTE_YA_DERIVADO');
    expect(() => politica.exigirDerivarIngreso(operador, derivado, [SECRETARIA])).toThrow(
      ExpedienteYaDerivadoError,
    );
  });

  it('más de un destino se rechaza siempre', () => {
    expect(() => politica.exigirDerivarIngreso(operador, sinDerivar, [SECRETARIA, UNIDAD])).toThrow(
      DerivacionMultipleNoPermitidaError,
    );
  });

  it('el destino no puede ser el área de origen (RN-03)', () => {
    expect(() => politica.exigirDerivarIngreso(operador, sinDerivar, [MESA])).toThrow(
      AreaDestinoIgualOrigenError,
    );
  });
});

describe('SituacionExpediente', () => {
  const fila = (areaDestinoId: string, finalidad: 'ATENCION' | 'CONOCIMIENTO', estado: string) => ({
    id: `${areaDestinoId}-${estado}`,
    areaDestinoId,
    finalidad,
    estado: estado as 'RECIBIDA',
  });
  const situacion = new SituacionExpediente([
    fila(SECRETARIA, 'ATENCION', 'PENDIENTE_RECEPCION'),
    fila(UNIDAD, 'CONOCIMIENTO', 'RECIBIDA'),
    fila(MESA, 'ATENCION', 'DEVUELTA'),
  ]);

  it('solo cuentan como vigentes las pendientes y las recibidas', () => {
    expect(situacion.vigentesDe(SECRETARIA)).toHaveLength(1);
    expect(situacion.vigentesDe(MESA)).toHaveLength(0);
    expect(situacion.atencionesVigentes().map((d) => d.areaDestinoId)).toEqual([SECRETARIA]);
  });

  it('en un ingreso sin derivaciones solo el operador queda habilitado para derivar', () => {
    const vacia = new SituacionExpediente([]);
    expect(vacia.habilitaDerivar(MESA, 'OPERADOR_MESA_PARTES')).toBe(true);
    expect(vacia.habilitaDerivar(SECRETARIA, 'USUARIO_AREA')).toBe(false);
    expect(situacion.habilitaDerivar(MESA, 'OPERADOR_MESA_PARTES')).toBe(false);
  });
});

// T108: derivar desde un área (FR-001, FR-016, FR-017, FR-018, H3-E1 a E3, E6).
describe('PoliticaDerivacion desde un área', () => {
  const DIRECCION = '0192f0c0-0000-7000-8000-0000000000c5';
  const usuarioArea = { rol: 'USUARIO_AREA', areaId: SECRETARIA };
  const vigente = (
    finalidad: 'ATENCION' | 'CONOCIMIENTO',
    estado: 'PENDIENTE_RECEPCION' | 'RECIBIDA',
    id = `${finalidad}-${estado}`,
  ) => ({ id, finalidad, estado });
  const propia = (extra: Record<string, unknown> = {}) => ({
    id: 'derivacion-propia',
    areaDestinoId: SECRETARIA,
    finalidad: 'ATENCION' as const,
    estado: 'RECIBIDA' as const,
    ...extra,
  });
  const codigoDe = (accion: () => void) => {
    try {
      accion();
    } catch (e) {
      return (e as { codigo?: string }).codigo ?? (e as Error).constructor.name;
    }
    return null;
  };

  it('una derivación de atención RECIBIDA habilita y es la que se cierra', () => {
    expect(
      politica.motivoNoPuedeDerivarDesdeArea(usuarioArea, [vigente('ATENCION', 'RECIBIDA', 'x')]),
    ).toEqual({ motivo: null, desdeId: 'x' });
  });

  it('Dirección General deriva lo que recibió, como cualquier área', () => {
    const direccion = { rol: 'DIRECCION_GENERAL', areaId: DIRECCION };
    expect(
      politica.motivoNoPuedeDerivarDesdeArea(direccion, [vigente('ATENCION', 'RECIBIDA', 'd')]),
    ).toEqual({ motivo: null, desdeId: 'd' });
  });

  it.each([
    ['un usuario de área sin derivación', 'USUARIO_AREA', []],
    ['Dirección sin derivación', 'DIRECCION_GENERAL', []],
    [
      'el administrador aunque tenga una',
      'ADMINISTRADOR_SISTEMA',
      [vigente('ATENCION', 'RECIBIDA')],
    ],
    [
      'el operador (derivar una devolución es de la historia 4)',
      'OPERADOR_MESA_PARTES',
      [vigente('ATENCION', 'RECIBIDA')],
    ],
  ])('no habilita a %s', (_nombre, rol, vigentes) => {
    expect(politica.motivoNoPuedeDerivarDesdeArea({ rol, areaId: SECRETARIA }, vigentes)).toEqual({
      motivo: 'SIN_PERMISO_DERIVAR',
      desdeId: null,
    });
  });

  it('con la atención pendiente de recepción pide confirmarla antes', () => {
    expect(
      politica.motivoNoPuedeDerivarDesdeArea(usuarioArea, [
        vigente('ATENCION', 'PENDIENTE_RECEPCION'),
      ]),
    ).toEqual({ motivo: 'RECEPCION_NO_CONFIRMADA', desdeId: null });
  });

  it('con solo conocimiento no habilita mientras FR-016 sea no (valor inicial)', () => {
    expect(
      politica.motivoNoPuedeDerivarDesdeArea(usuarioArea, [vigente('CONOCIMIENTO', 'RECIBIDA')]),
    ).toEqual({ motivo: 'SIN_PERMISO_DERIVAR', desdeId: null });
    expect(
      politica.motivoNoPuedeDerivarDesdeArea(usuarioArea, [
        vigente('CONOCIMIENTO', 'PENDIENTE_RECEPCION'),
      ]),
    ).toEqual({ motivo: 'SIN_PERMISO_DERIVAR', desdeId: null });
  });

  it('con FR-016 en sí, el conocimiento recibido habilita y el pendiente pide confirmar', () => {
    const conConocimiento = new PoliticaDerivacion({
      conocimientoDeriva: true,
      atencionSimultanea: false,
    });
    expect(
      conConocimiento.motivoNoPuedeDerivarDesdeArea(usuarioArea, [
        vigente('CONOCIMIENTO', 'RECIBIDA', 'c'),
      ]),
    ).toEqual({ motivo: null, desdeId: 'c' });
    expect(
      conConocimiento.motivoNoPuedeDerivarDesdeArea(usuarioArea, [
        vigente('CONOCIMIENTO', 'PENDIENTE_RECEPCION'),
      ]),
    ).toEqual({ motivo: 'RECEPCION_NO_CONFIRMADA', desdeId: null });
  });

  it('entre varias vigentes elige la de atención recibida', () => {
    const conConocimiento = new PoliticaDerivacion({
      conocimientoDeriva: true,
      atencionSimultanea: false,
    });
    expect(
      conConocimiento.motivoNoPuedeDerivarDesdeArea(usuarioArea, [
        vigente('CONOCIMIENTO', 'RECIBIDA', 'c'),
        vigente('ATENCION', 'RECIBIDA', 'a'),
      ]).desdeId,
    ).toBe('a');
  });

  describe('exigirDerivarDesdeArea', () => {
    const exigir = (
      desde: ReturnType<typeof propia>,
      usuario: { rol: string; areaId: string } = usuarioArea,
      destinos: string[] = [UNIDAD],
    ) => codigoDe(() => politica.exigirDerivarDesdeArea(usuario, desde, destinos));

    it('acepta la derivación propia de atención recibida hacia otra área', () => {
      expect(exigir(propia())).toBeNull();
    });

    it('una derivación de otra área es SIN_PERMISO_DERIVAR (403)', () => {
      expect(exigir(propia({ areaDestinoId: UNIDAD }))).toBe('SIN_PERMISO_DERIVAR');
    });

    it('un rol sin permiso es SIN_PERMISO_DERIVAR', () => {
      expect(exigir(propia(), { rol: 'ADMINISTRADOR_SISTEMA', areaId: SECRETARIA })).toBe(
        'SIN_PERMISO_DERIVAR',
      );
      expect(exigir(propia(), { rol: 'OPERADOR_MESA_PARTES', areaId: SECRETARIA })).toBe(
        'SIN_PERMISO_DERIVAR',
      );
    });

    it('pendiente de recepción: RECEPCION_NO_CONFIRMADA (H3-E2)', () => {
      expect(exigir(propia({ estado: 'PENDIENTE_RECEPCION' }))).toBe('RECEPCION_NO_CONFIRMADA');
    });

    it.each(['DEVUELTA', 'DERIVADA'])(
      'ya %s: otra persona actuó antes, DERIVACION_CAMBIO_ESTADO (D2)',
      (estado) => {
        expect(exigir(propia({ estado }))).toBe('DERIVACION_CAMBIO_ESTADO');
      },
    );

    it('conocimiento no habilita con FR-016 en no', () => {
      expect(exigir(propia({ finalidad: 'CONOCIMIENTO' }))).toBe('SIN_PERMISO_DERIVAR');
    });

    it('el destino no puede ser la propia área (RN-03)', () => {
      expect(exigir(propia(), usuarioArea, [SECRETARIA])).toBe('AREA_DESTINO_IGUAL_ORIGEN');
    });

    it('más de un destino no se admite todavía', () => {
      expect(exigir(propia(), usuarioArea, [UNIDAD, MESA])).toBe(
        'DERIVACION_MULTIPLE_NO_PERMITIDA',
      );
    });
  });

  describe('cierre de la derivación propia (FR-018)', () => {
    it('solo se cierra si lo derivado era atención y se deriva para atención', () => {
      expect(politica.cierraAlDerivar({ finalidad: 'ATENCION' }, 'ATENCION')).toBe(true);
      expect(politica.cierraAlDerivar({ finalidad: 'ATENCION' }, 'CONOCIMIENTO')).toBe(false);
      expect(politica.cierraAlDerivar({ finalidad: 'CONOCIMIENTO' }, 'ATENCION')).toBe(false);
      expect(politica.cierraAlDerivar({ finalidad: 'CONOCIMIENTO' }, 'CONOCIMIENTO')).toBe(false);
    });
  });

  describe('una sola atención vigente (FR-017)', () => {
    const fila = (
      id: string,
      estado: 'RECIBIDA' | 'DEVUELTA',
      finalidad = 'ATENCION' as const,
    ) => ({
      id,
      areaDestinoId: UNIDAD,
      finalidad,
      estado,
    });
    const situacion = new SituacionExpediente([
      fila('otra', 'RECIBIDA'),
      fila('vieja', 'DEVUELTA'),
    ]);
    const exigirUnica = (p: PoliticaDerivacion, cierra: string | null, finalidad: string) =>
      codigoDe(() => p.exigirAtencionUnica(situacion, cierra, finalidad as 'ATENCION'));

    it('con FR-017 en no, otra atención vigente impide una nueva para atención', () => {
      expect(exigirUnica(politica, null, 'ATENCION')).toBe('ATENCION_YA_VIGENTE');
    });

    it('la que se cierra en la misma operación no cuenta', () => {
      expect(exigirUnica(politica, 'otra', 'ATENCION')).toBeNull();
    });

    it('derivar para conocimiento no choca con la atención vigente', () => {
      expect(exigirUnica(politica, null, 'CONOCIMIENTO')).toBeNull();
    });

    it('con FR-017 en sí se admiten varias atenciones', () => {
      const simultanea = new PoliticaDerivacion({
        conocimientoDeriva: false,
        atencionSimultanea: true,
      });
      expect(exigirUnica(simultanea, null, 'ATENCION')).toBeNull();
    });
  });
});

// T139: Mesa de Partes vuelve a derivar una devolución recibida (FR-001.3, FR-018).
describe('PoliticaDerivacion con una devolución en Mesa de Partes', () => {
  const devolucion = (extra: Record<string, unknown> = {}) => ({
    id: 'devolucion',
    areaDestinoId: MESA,
    finalidad: 'ATENCION' as const,
    estado: 'RECIBIDA' as const,
    esDevolucion: true,
    ...extra,
  });
  const codigoDe = (accion: () => void) => {
    try {
      accion();
    } catch (e) {
      return (e as { codigo?: string }).codigo ?? (e as Error).constructor.name;
    }
    return null;
  };

  it('el operador deriva la devolución recibida, de cualquier finalidad', () => {
    for (const finalidad of ['ATENCION', 'CONOCIMIENTO'] as const) {
      expect(
        codigoDe(() =>
          politica.exigirDerivarDesdeArea(operador, devolucion({ finalidad }), [SECRETARIA]),
        ),
      ).toBeNull();
    }
  });

  it('pendiente de recepción pide confirmarla; cerrada es 409 con el estado', () => {
    expect(
      codigoDe(() =>
        politica.exigirDerivarDesdeArea(operador, devolucion({ estado: 'PENDIENTE_RECEPCION' }), [
          SECRETARIA,
        ]),
      ),
    ).toBe('RECEPCION_NO_CONFIRMADA');
    expect(
      codigoDe(() =>
        politica.exigirDerivarDesdeArea(operador, devolucion({ estado: 'DERIVADA' }), [SECRETARIA]),
      ),
    ).toBe('DERIVACION_CAMBIO_ESTADO');
  });

  it('el operador no deriva desde una derivación que no es devolución, ni desde otra área', () => {
    expect(
      codigoDe(() =>
        politica.exigirDerivarDesdeArea(operador, devolucion({ esDevolucion: false }), [
          SECRETARIA,
        ]),
      ),
    ).toBe('SIN_PERMISO_DERIVAR');
    expect(
      codigoDe(() =>
        politica.exigirDerivarDesdeArea(operador, devolucion({ areaDestinoId: UNIDAD }), [
          SECRETARIA,
        ]),
      ),
    ).toBe('SIN_PERMISO_DERIVAR');
  });

  it('el destino no puede ser Mesa de Partes (RN-03)', () => {
    expect(codigoDe(() => politica.exigirDerivarDesdeArea(operador, devolucion(), [MESA]))).toBe(
      'AREA_DESTINO_IGUAL_ORIGEN',
    );
  });

  it('cierra la devolución como DERIVADA con cualquier finalidad, solo en Mesa de Partes', () => {
    const d = { finalidad: 'CONOCIMIENTO' as const, esDevolucion: true };
    expect(politica.cierraAlDerivar(d, 'ATENCION', 'OPERADOR_MESA_PARTES')).toBe(true);
    expect(politica.cierraAlDerivar(d, 'CONOCIMIENTO', 'OPERADOR_MESA_PARTES')).toBe(true);
    // Un área común sigue la regla de FR-018.
    expect(politica.cierraAlDerivar(d, 'ATENCION', 'USUARIO_AREA')).toBe(false);
    expect(
      politica.cierraAlDerivar({ ...d, finalidad: 'ATENCION' }, 'CONOCIMIENTO', 'USUARIO_AREA'),
    ).toBe(false);
    // Una derivación común no es una devolución.
    expect(
      politica.cierraAlDerivar(
        { finalidad: 'CONOCIMIENTO', esDevolucion: false },
        'ATENCION',
        'OPERADOR_MESA_PARTES',
      ),
    ).toBe(false);
  });

  describe('motivoNoPuedeDerivarDevolucion (para preparar el diálogo)', () => {
    it('sin devoluciones vigentes: el expediente ya está derivado', () => {
      expect(politica.motivoNoPuedeDerivarDevolucion([])).toEqual({
        motivo: 'EXPEDIENTE_YA_DERIVADO',
        desdeId: null,
      });
    });
    it('con una recibida, la elige', () => {
      expect(
        politica.motivoNoPuedeDerivarDevolucion([
          devolucion({ id: 'a', estado: 'PENDIENTE_RECEPCION' }),
          devolucion({ id: 'b' }),
        ]),
      ).toEqual({ motivo: null, desdeId: 'b' });
    });
    it('con solo pendientes pide confirmar', () => {
      expect(
        politica.motivoNoPuedeDerivarDevolucion([devolucion({ estado: 'PENDIENTE_RECEPCION' })]),
      ).toEqual({ motivo: 'RECEPCION_NO_CONFIRMADA', desdeId: null });
    });
  });
});
