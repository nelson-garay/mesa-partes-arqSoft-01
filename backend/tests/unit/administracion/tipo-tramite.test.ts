// T113 — Reglas del catálogo (data-model.md › condicion_tipo_tramite.requisitos,
// condicion_tipo_tramite.costo, condicion_tipo_tramite.plazo_dias_habiles,
// condicion_tipo_tramite.area_destino_id, condicion_tipo_tramite.numero_version; FR-021 a FR-025)
// y casos de uso del catálogo con dobles en memoria.
import { CambiarCondicionesUseCase } from '../../../src/modules/administracion/application/cambiar-condiciones.use-case.js';
import { CambiarEstadoTipoTramiteUseCase } from '../../../src/modules/administracion/application/cambiar-estado-tipo-tramite.use-case.js';
import { CrearTipoTramiteUseCase } from '../../../src/modules/administracion/application/crear-tipo-tramite.use-case.js';
import { EditarTipoTramiteUseCase } from '../../../src/modules/administracion/application/editar-tipo-tramite.use-case.js';
import { Area } from '../../../src/modules/administracion/domain/area.js';
import {
  CondicionesTipoTramite,
  validarCondiciones,
} from '../../../src/modules/administracion/domain/condiciones-tipo-tramite.js';
import { TipoTramite } from '../../../src/modules/administracion/domain/tipo-tramite.js';
import {
  ConflictoVersionError,
  DatosInvalidosError,
  ReglaNegocioError,
} from '../../../src/shared/errores.js';
import {
  AreasEnMemoria,
  HistorialEnMemoria,
  RelojFijo,
  TiposEnMemoria,
  UowEnMemoria,
} from './dobles.js';

const MESA = new Area('0193a5c2-0000-7000-8000-0000000000a2', 'Mesa de Partes', 'ACTIVA', 1);
const SECRETARIA = new Area('0193a5c2-0000-7000-8000-0000000000a4', 'Secretaría', 'ACTIVA', 1);
const CERRADA = new Area('0193a5c2-0000-7000-8000-0000000000a3', 'Área Cerrada', 'DESACTIVADA', 2);
const ADMIN_ID = '0193a5c2-0000-7000-8000-0000000000ff';
const AYER = new Date('2026-11-30T14:00:00.000Z');
const AHORA = new Date('2026-12-01T14:00:00.000Z');

const datos = (cambios: Record<string, unknown> = {}) => ({
  requisitos: [] as string[],
  costo: '0',
  plazoDiasHabiles: 5,
  area: MESA as Area | null,
  ...cambios,
});

function camposConError(fn: () => unknown): string[] {
  try {
    fn();
  } catch (error) {
    if (error instanceof DatosInvalidosError) return error.errores.map((e) => e.campo);
    throw error;
  }
  throw new Error('Se esperaba un error de datos');
}

function vigente(cambios: Partial<Record<string, unknown>> = {}): CondicionesTipoTramite {
  return new CondicionesTipoTramite({
    id: '0193a5c2-0000-7000-c000-000000000001',
    tipoTramiteId: '0193a5c2-0000-7000-d000-000000000001',
    numeroVersion: 1,
    requisitos: [],
    costo: '0.00',
    plazoDiasHabiles: 5,
    areaDestinoId: MESA.id,
    areaDestinoNombre: MESA.nombre,
    vigenteDesde: AYER,
    vigenteHasta: null,
    registradaPor: ADMIN_ID,
    ...cambios,
  });
}

const tipo = (estado: 'ACTIVO' | 'DESACTIVADO' = 'ACTIVO') =>
  new TipoTramite(
    '0193a5c2-0000-7000-d000-000000000001',
    'Constancia de Estudios',
    estado,
    1,
    vigente(),
  );

describe('condiciones (condicion_tipo_tramite.*)', () => {
  test('cero requisitos y costo 0 = gratuito (FR-022, H5-E1)', () => {
    const c = validarCondiciones(datos());
    expect(c).toEqual({
      requisitos: [],
      costo: '0.00',
      plazoDiasHabiles: 5,
      areaDestinoId: MESA.id,
      areaDestinoNombre: MESA.nombre,
    });
    expect(vigente().gratuito).toBe(true);
    expect(vigente({ costo: '12.50' }).gratuito).toBe(false);
  });

  test('requisitos: se recortan, se conservan en orden y cada uno tiene de 1 a 500 caracteres', () => {
    expect(
      validarCondiciones(datos({ requisitos: [' Solicitud simple ', 'Copia de DNI'] })).requisitos,
    ).toEqual(['Solicitud simple', 'Copia de DNI']);
    expect(camposConError(() => validarCondiciones(datos({ requisitos: ['ok', '   '] })))).toEqual([
      'requisitos.1',
    ]);
    expect(
      camposConError(() => validarCondiciones(datos({ requisitos: ['x'.repeat(501)] }))),
    ).toEqual(['requisitos.0']);
  });

  test.each([
    ['0', '0.00'],
    ['15', '15.00'],
    ['15.5', '15.50'],
    ['12345678.99', '12345678.99'],
  ])('costo %p se guarda como %p (soles con dos decimales)', (costo, esperado) => {
    expect(validarCondiciones(datos({ costo })).costo).toBe(esperado);
  });

  test.each(['-1', '-0.01', '1.234', 'abc', '', '123456789'])('rechaza el costo %p', (costo) => {
    expect(camposConError(() => validarCondiciones(datos({ costo })))).toEqual(['costo']);
  });

  test.each([0, -3, 1.5, 366])('rechaza el plazo %p (entero de 1 a 365 días hábiles)', (plazo) => {
    expect(camposConError(() => validarCondiciones(datos({ plazoDiasHabiles: plazo })))).toEqual([
      'plazoDiasHabiles',
    ]);
  });

  test('indica todo lo que falta a la vez (H5-E2)', () => {
    expect(
      camposConError(() =>
        validarCondiciones(datos({ costo: '-5', plazoDiasHabiles: 0, area: null })),
      ),
    ).toEqual(['costo', 'plazoDiasHabiles', 'areaDestinoId']);
  });

  test('el área destino debe estar activa (FR-022)', () => {
    try {
      validarCondiciones(datos({ area: CERRADA }));
      throw new Error('no falló');
    } catch (error) {
      expect((error as ReglaNegocioError).codigo).toBe('AREA_DESACTIVADA');
    }
  });

  test('una versión rige desde su inicio y, cerrada, hasta su fin', () => {
    const c = vigente();
    expect(c.vigenteEn(AYER)).toBe(true);
    expect(c.vigenteEn(new Date(AYER.getTime() - 1))).toBe(false);
    const cerrada = c.cerrar(AHORA);
    expect(cerrada.vigenteHasta).toEqual(AHORA);
    expect(cerrada.vigenteEn(AHORA)).toBe(false);
  });
});

describe('tipo de trámite', () => {
  test('el nombre tiene de 3 a 200 caracteres; renombrar no crea una versión', () => {
    expect(TipoTramite.validarNombre('  Constancia  ')).toBe('Constancia');
    expect(() => TipoTramite.validarNombre('ab')).toThrow(DatosInvalidosError);
    expect(() => TipoTramite.validarNombre('x'.repeat(201))).toThrow(DatosInvalidosError);
    const renombrado = tipo().renombrar('Constancia de Matrícula');
    expect(renombrado.nombre).toBe('Constancia de Matrícula');
    expect(renombrado.condicionVigente.numeroVersion).toBe(1);
    expect(renombrado.version).toBe(1);
  });

  test('cambiar las condiciones cierra la vigente e incrementa el número de versión (FR-023)', () => {
    const nuevas = validarCondiciones(datos({ costo: '12.50' }));
    const cambio = tipo().cambiarCondiciones(nuevas, { desde: AHORA, registradaPor: ADMIN_ID });
    expect(cambio.cerrada).toMatchObject({ numeroVersion: 1, vigenteHasta: AHORA });
    expect(cambio.nueva).toMatchObject({
      numeroVersion: 2,
      costo: '12.50',
      vigenteDesde: AHORA,
      registradaPor: ADMIN_ID,
    });
  });

  test('las mismas condiciones no son una versión nueva', () => {
    expect(() =>
      tipo().cambiarCondiciones(validarCondiciones(datos()), {
        desde: AHORA,
        registradaPor: ADMIN_ID,
      }),
    ).toThrow(expect.objectContaining({ codigo: 'CONDICIONES_SIN_CAMBIOS' }));
  });

  test('es ofrecible solo si está activo y su área destino también (FR-025)', () => {
    expect(tipo('ACTIVO').esOfrecible(true)).toBe(true);
    expect(tipo('ACTIVO').esOfrecible(false)).toBe(false);
    expect(tipo('DESACTIVADO').esOfrecible(true)).toBe(false);
  });

  test('no se activa si su área destino está desactivada', () => {
    expect(tipo('DESACTIVADO').activar(MESA).estado).toBe('ACTIVO');
    expect(() => tipo('DESACTIVADO').activar(CERRADA)).toThrow(
      expect.objectContaining({ codigo: 'AREA_DESTINO_DESACTIVADA' }),
    );
    expect(tipo('ACTIVO').desactivar().estado).toBe('DESACTIVADO');
  });
});

describe('casos de uso del catálogo', () => {
  function preparar() {
    const areas = new AreasEnMemoria(MESA, SECRETARIA, CERRADA);
    const tipos = new TiposEnMemoria(areas);
    const historial = new HistorialEnMemoria();
    const uow = new UowEnMemoria();
    const reloj = new RelojFijo(AHORA);
    return {
      tipos,
      historial,
      reloj,
      crear: new CrearTipoTramiteUseCase({ tipos, areas, historial, uow, reloj }),
      editar: new EditarTipoTramiteUseCase({ tipos, historial, uow }),
      condiciones: new CambiarCondicionesUseCase({ tipos, areas, historial, uow, reloj }),
      estado: new CambiarEstadoTipoTramiteUseCase({ tipos, areas, historial, uow }),
    };
  }
  const nuevo = {
    actorId: ADMIN_ID,
    nombre: ' Constancia de Estudios ',
    requisitos: [],
    costo: '0',
    plazoDiasHabiles: 3,
    areaDestinoId: MESA.id,
  };

  test('crear registra la versión 1 y TIPO_TRAMITE_CREADO', async () => {
    const { crear, historial } = preparar();
    const t = await crear.ejecutar(nuevo);
    expect(t).toMatchObject({ nombre: 'Constancia de Estudios', estado: 'ACTIVO', version: 1 });
    expect(t.condicionVigente).toMatchObject({ numeroVersion: 1, costo: '0.00', requisitos: [] });
    expect(historial.eventos).toEqual([
      {
        accion: 'TIPO_TRAMITE_CREADO',
        entidad: { tipo: 'TIPO_TRAMITE', id: t.id, etiqueta: 'Constancia de Estudios' },
        detalle: {
          nuevo: {
            nombre: 'Constancia de Estudios',
            estado: 'ACTIVO',
            condiciones: {
              numeroVersion: 1,
              requisitos: [],
              costo: '0.00',
              plazoDiasHabiles: 3,
              areaDestinoId: MESA.id,
              areaDestinoNombre: MESA.nombre,
            },
          },
        },
      },
    ]);
  });

  test('crear con datos inválidos no registra nada', async () => {
    const { crear, historial } = preparar();
    await expect(crear.ejecutar({ ...nuevo, costo: '-1' })).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    await expect(crear.ejecutar({ ...nuevo, areaDestinoId: CERRADA.id })).rejects.toMatchObject({
      codigo: 'AREA_DESACTIVADA',
    });
    expect(historial.eventos).toEqual([]);
  });

  test('cambiar condiciones registra la anterior y la nueva; exige la versión leída', async () => {
    const { crear, condiciones, historial, tipos, reloj } = preparar();
    const t = await crear.ejecutar(nuevo);
    reloj.avanzar(60_000);
    const cambiado = await condiciones.ejecutar({
      actorId: ADMIN_ID,
      tipoId: t.id,
      version: 1,
      requisitos: ['Solicitud'],
      costo: '10',
      plazoDiasHabiles: 3,
      areaDestinoId: SECRETARIA.id,
    });
    expect(cambiado.version).toBe(2);
    expect(cambiado.condicionVigente).toMatchObject({ numeroVersion: 2, costo: '10.00' });
    expect((await tipos.versiones(t.id)).map((v) => [v.numeroVersion, v.vigenteHasta])).toEqual([
      [2, null],
      [1, reloj.ahora()],
    ]);
    const evento = historial.eventos[1]!;
    expect(evento.accion).toBe('CONDICIONES_TIPO_TRAMITE_CAMBIADAS');
    expect(evento.detalle).toMatchObject({
      anterior: { numeroVersion: 1, costo: '0.00', requisitos: [], areaDestinoNombre: MESA.nombre },
      nuevo: {
        numeroVersion: 2,
        costo: '10.00',
        requisitos: ['Solicitud'],
        areaDestinoNombre: SECRETARIA.nombre,
      },
      vigenteDesde: reloj.ahora().toISOString(),
    });

    await expect(
      condiciones.ejecutar({
        actorId: ADMIN_ID,
        tipoId: t.id,
        version: 1,
        requisitos: [],
        costo: '20',
        plazoDiasHabiles: 3,
        areaDestinoId: MESA.id,
      }),
    ).rejects.toBeInstanceOf(ConflictoVersionError);
  });

  test('editar el nombre registra TIPO_TRAMITE_EDITADO sin crear versión', async () => {
    const { crear, editar, historial, tipos } = preparar();
    const t = await crear.ejecutar(nuevo);
    const editado = await editar.ejecutar({ tipoId: t.id, version: 1, nombre: 'Constancia' });
    expect(editado).toMatchObject({ nombre: 'Constancia', version: 2 });
    expect(await tipos.versiones(t.id)).toHaveLength(1);
    expect(historial.eventos[1]).toMatchObject({
      accion: 'TIPO_TRAMITE_EDITADO',
      detalle: { anterior: { nombre: 'Constancia de Estudios' }, nuevo: { nombre: 'Constancia' } },
    });
  });

  test('desactivar y activar registran sus eventos; no se activa con el área destino desactivada', async () => {
    const { crear, estado, historial, tipos } = preparar();
    const t = await crear.ejecutar(nuevo);
    const desactivado = await estado.ejecutar({ tipoId: t.id, version: 1, estado: 'DESACTIVADO' });
    expect(desactivado.estado).toBe('DESACTIVADO');
    expect(historial.eventos[1]).toMatchObject({
      accion: 'TIPO_TRAMITE_DESACTIVADO',
      detalle: { anterior: { estado: 'ACTIVO' }, nuevo: { estado: 'DESACTIVADO' } },
    });

    tipos.areaDestinoDe.set(t.id, CERRADA.id);
    await expect(
      estado.ejecutar({ tipoId: t.id, version: 2, estado: 'ACTIVO' }),
    ).rejects.toMatchObject({ codigo: 'AREA_DESTINO_DESACTIVADA' });
    tipos.areaDestinoDe.delete(t.id);
    expect((await estado.ejecutar({ tipoId: t.id, version: 2, estado: 'ACTIVO' })).estado).toBe(
      'ACTIVO',
    );
    expect(historial.acciones()).toEqual([
      'TIPO_TRAMITE_CREADO',
      'TIPO_TRAMITE_DESACTIVADO',
      'TIPO_TRAMITE_ACTIVADO',
    ]);
  });

  test('es ReglaNegocioError (409) una condición igual a la vigente', async () => {
    const { crear, condiciones } = preparar();
    const t = await crear.ejecutar(nuevo);
    await expect(
      condiciones.ejecutar({ ...nuevo, tipoId: t.id, version: 1 }),
    ).rejects.toBeInstanceOf(ReglaNegocioError);
  });
});
