// T102 — Reglas de área (data-model.md › area.nombre, area.estado, area.version; FR-017 a
// FR-020): longitud y recorte del nombre; un área desactivada no se asigna; un área en uso no se
// desactiva y se informa cuántos usuarios activos y cuántos tipos de trámite activos la usan,
// sin nombres. También los casos de uso que la crean, editan y activan o desactivan.
import { CambiarEstadoAreaUseCase } from '../../../src/modules/administracion/application/cambiar-estado-area.use-case.js';
import { CrearAreaUseCase } from '../../../src/modules/administracion/application/crear-area.use-case.js';
import { EditarAreaUseCase } from '../../../src/modules/administracion/application/editar-area.use-case.js';
import { Area } from '../../../src/modules/administracion/domain/area.js';
import { Asignacion } from '../../../src/modules/administracion/domain/asignacion.js';
import {
  ConflictoVersionError,
  DatosInvalidosError,
  NoEncontradoError,
  ReglaNegocioError,
} from '../../../src/shared/errores.js';
import {
  AreasEnMemoria,
  DerivacionesPendientesEnMemoria,
  HistorialEnMemoria,
  UowEnMemoria,
} from './dobles.js';

const ID = '0193a5c2-0000-7000-8000-0000000000a2';
const MESA = new Area(ID, 'Mesa de Partes', 'ACTIVA', 1);
const SIN_USO = { usuariosActivos: 0, tiposTramiteActivos: 0, derivacionesPendientes: 0 };

function errorDe(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un error');
}

async function errorAsincrono(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un error');
}

describe('nombre del área (area.nombre)', () => {
  test('recorta los espacios extremos y acepta de 3 a 120 caracteres', () => {
    expect(Area.validarNombre('  Mesa de Partes  ')).toBe('Mesa de Partes');
    expect(Area.validarNombre('TIC')).toBe('TIC');
    expect(Area.validarNombre('á'.repeat(120))).toHaveLength(120);
  });

  test.each(['', 'ab', '   ab   ', 'x'.repeat(121)])('rechaza %p', (nombre) => {
    const error = errorDe(() => Area.validarNombre(nombre));
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).errores[0]!.campo).toBe('nombre');
  });

  test('renombrar valida el nombre y conserva el estado y la versión', () => {
    const renombrada = MESA.renombrar('  Mesa de Partes Central ');
    expect(renombrada).toMatchObject({
      id: ID,
      nombre: 'Mesa de Partes Central',
      estado: 'ACTIVA',
      version: 1,
    });
    expect(errorDe(() => MESA.renombrar('x'))).toBeInstanceOf(DatosInvalidosError);
  });
});

describe('estado del área (FR-019, FR-020)', () => {
  test('un área desactivada no se asigna a un usuario', () => {
    const desactivada = MESA.desactivar(SIN_USO);
    const error = errorDe(() =>
      Asignacion.nueva({
        rol: 'USUARIO_AREA',
        area: desactivada,
        desde: new Date(),
        registradaPor: null,
      }),
    );
    expect((error as ReglaNegocioError).codigo).toBe('AREA_DESACTIVADA');
  });

  test('sin uso se desactiva y luego se reactiva', () => {
    const desactivada = MESA.desactivar(SIN_USO);
    expect(desactivada.estado).toBe('DESACTIVADA');
    expect(desactivada.activa).toBe(false);
    expect(desactivada.activar().estado).toBe('ACTIVA');
  });

  test.each([
    [{ usuariosActivos: 2, tiposTramiteActivos: 0, derivacionesPendientes: 0 }],
    [{ usuariosActivos: 0, tiposTramiteActivos: 1, derivacionesPendientes: 0 }],
    [{ usuariosActivos: 3, tiposTramiteActivos: 4, derivacionesPendientes: 0 }],
  ])('en uso (%o) no se desactiva e informa solo las cantidades', (uso) => {
    const error = errorDe(() => MESA.desactivar(uso));
    expect(error).toBeInstanceOf(ReglaNegocioError);
    expect((error as ReglaNegocioError).codigo).toBe('AREA_EN_USO');
    // Solo cantidades: ni nombres ni identificadores (FR-020, minimización de datos).
    expect((error as ReglaNegocioError).detalle).toEqual(uso);
    expect((error as Error).message).toMatch(/usuarios|tipos de trámite/);
  });

  test('con derivaciones que requieren acción no se desactiva e informa cuántas (003, D16)', () => {
    const error = errorDe(() => MESA.desactivar({ ...SIN_USO, derivacionesPendientes: 2 }));
    expect((error as ReglaNegocioError).codigo).toBe('AREA_EN_USO');
    expect((error as ReglaNegocioError).detalle).toEqual({
      usuariosActivos: 0,
      tiposTramiteActivos: 0,
      derivacionesPendientes: 2,
    });
    expect((error as Error).message).toMatch(/2 derivaciones/);
  });

  test('el mensaje solo menciona las derivaciones cuando las hay', () => {
    const sin = errorDe(() => MESA.desactivar({ ...SIN_USO, usuariosActivos: 1 }));
    expect((sin as Error).message).not.toMatch(/derivaci/);
    const una = errorDe(() => MESA.desactivar({ ...SIN_USO, derivacionesPendientes: 1 }));
    expect((una as Error).message).toMatch(/1 derivación /);
  });
});

describe('casos de uso de áreas', () => {
  function preparar() {
    const areas = new AreasEnMemoria(MESA);
    const historial = new HistorialEnMemoria();
    const uow = new UowEnMemoria();
    const derivacionesPendientes = new DerivacionesPendientesEnMemoria();
    return {
      areas,
      historial,
      derivacionesPendientes,
      crear: new CrearAreaUseCase({ areas, historial, uow }),
      editar: new EditarAreaUseCase({ areas, historial, uow }),
      estado: new CambiarEstadoAreaUseCase({ areas, historial, uow, derivacionesPendientes }),
    };
  }

  test('CrearArea crea un área activa y registra AREA_CREADA', async () => {
    const { crear, historial } = preparar();
    const area = await crear.ejecutar({ nombre: '  Secretaría Académica ' });
    expect(area).toMatchObject({ nombre: 'Secretaría Académica', estado: 'ACTIVA', version: 1 });
    expect(historial.eventos).toEqual([
      {
        accion: 'AREA_CREADA',
        entidad: { tipo: 'AREA', id: area.id, etiqueta: 'Secretaría Académica' },
        detalle: { nuevo: { nombre: 'Secretaría Académica', estado: 'ACTIVA' } },
      },
    ]);
  });

  test('CrearArea rechaza un nombre repetido sin distinguir mayúsculas, tildes ni espacios (H4-E2)', async () => {
    const { crear, historial } = preparar();
    const error = await errorAsincrono(crear.ejecutar({ nombre: ' mesa de pártes ' }));
    expect((error as ReglaNegocioError).codigo).toBe('NOMBRE_DUPLICADO');
    expect(historial.eventos).toEqual([]);
  });

  test('EditarArea registra el nombre anterior y el nuevo; exige la versión leída', async () => {
    const { editar, historial } = preparar();
    const area = await editar.ejecutar({
      areaId: ID,
      version: 1,
      nombre: 'Mesa de Partes Central',
    });
    expect(area).toMatchObject({ nombre: 'Mesa de Partes Central', version: 2 });
    expect(historial.eventos).toEqual([
      {
        accion: 'AREA_EDITADA',
        entidad: { tipo: 'AREA', id: ID, etiqueta: 'Mesa de Partes Central' },
        detalle: {
          anterior: { nombre: 'Mesa de Partes' },
          nuevo: { nombre: 'Mesa de Partes Central' },
        },
      },
    ]);
    expect(
      await errorAsincrono(editar.ejecutar({ areaId: ID, version: 1, nombre: 'Otro Nombre' })),
    ).toBeInstanceOf(ConflictoVersionError);
    expect(
      await errorAsincrono(
        editar.ejecutar({
          areaId: '0193a5c2-0000-7000-8000-00000000dead',
          version: 1,
          nombre: 'Nada',
        }),
      ),
    ).toBeInstanceOf(NoEncontradoError);
  });

  test('EditarArea sin cambios no guarda ni registra nada', async () => {
    const { editar, historial } = preparar();
    const area = await editar.ejecutar({ areaId: ID, version: 1, nombre: ' Mesa de Partes ' });
    expect(area.version).toBe(1);
    expect(historial.eventos).toEqual([]);
  });

  test('CambiarEstadoArea en uso responde con las cantidades y bloquea el área (FOR UPDATE)', async () => {
    const { estado, areas, historial } = preparar();
    areas.uso.set(ID, { usuariosActivos: 2, tiposTramiteActivos: 1 });
    const error = await errorAsincrono(
      estado.ejecutar({ areaId: ID, version: 1, estado: 'DESACTIVADA' }),
    );
    expect((error as ReglaNegocioError).codigo).toBe('AREA_EN_USO');
    expect((error as ReglaNegocioError).detalle).toEqual({
      usuariosActivos: 2,
      tiposTramiteActivos: 1,
      derivacionesPendientes: 0,
    });
    expect(areas.bloqueadas).toEqual([ID]);
    expect(historial.eventos).toEqual([]);
    expect((await areas.obtener(ID))!.estado).toBe('ACTIVA');
  });

  test('CambiarEstadoArea cuenta las derivaciones pendientes por el puerto (003)', async () => {
    const { estado, areas, historial, derivacionesPendientes } = preparar();
    derivacionesPendientes.porArea.set(ID, 3);
    const error = await errorAsincrono(
      estado.ejecutar({ areaId: ID, version: 1, estado: 'DESACTIVADA' }),
    );
    expect((error as ReglaNegocioError).detalle).toMatchObject({ derivacionesPendientes: 3 });
    expect(areas.bloqueadas).toEqual([ID]);
    expect(historial.eventos).toEqual([]);
  });

  test('CambiarEstadoArea sin uso desactiva y reactiva, con sus eventos', async () => {
    const { estado, historial } = preparar();
    const desactivada = await estado.ejecutar({ areaId: ID, version: 1, estado: 'DESACTIVADA' });
    expect(desactivada).toMatchObject({ estado: 'DESACTIVADA', version: 2 });
    const activa = await estado.ejecutar({ areaId: ID, version: 2, estado: 'ACTIVA' });
    expect(activa).toMatchObject({ estado: 'ACTIVA', version: 3 });
    expect(historial.eventos.map((e) => [e.accion, e.detalle])).toEqual([
      ['AREA_DESACTIVADA', { anterior: { estado: 'ACTIVA' }, nuevo: { estado: 'DESACTIVADA' } }],
      ['AREA_ACTIVADA', { anterior: { estado: 'DESACTIVADA' }, nuevo: { estado: 'ACTIVA' } }],
    ]);
  });

  test('CambiarEstadoArea al mismo estado no cambia nada; con versión vieja, conflicto', async () => {
    const { estado, historial } = preparar();
    expect((await estado.ejecutar({ areaId: ID, version: 1, estado: 'ACTIVA' })).version).toBe(1);
    expect(historial.eventos).toEqual([]);
    expect(
      await errorAsincrono(estado.ejecutar({ areaId: ID, version: 5, estado: 'DESACTIVADA' })),
    ).toBeInstanceOf(ConflictoVersionError);
  });
});
