// T069: lo que necesita el diálogo de derivar (FR-002, FR-003, H1-E1 a E5). No registra nada.
import { PrepararDerivacionUseCase } from '../../../src/modules/derivacion/application/preparar-derivacion.use-case.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import { NoEncontradoError } from '../../../src/shared/errores.js';
import {
  armarPuertos,
  derivacionRegistrada,
  DIRECCION,
  DIRECTOR,
  EXPEDIENTE,
  INACTIVA,
  OPERADOR,
  reloj,
  SECRETARIA,
  SECRETARIO,
  UNIDAD,
} from './dobles.js';

const armar = (resumen: Parameters<typeof armarPuertos>[0] = {}) => {
  const p = armarPuertos(resumen);
  const caso = new PrepararDerivacionUseCase({ ...p, politica: new PoliticaDerivacion() });
  return { ...p, caso, preparar: () => caso.ejecutar(EXPEDIENTE, OPERADOR) };
};

it('sugiere el área congelada, avisa la revisión y lista las áreas con su personal', async () => {
  const { preparar, eventos, pasos } = armar();
  const r = await preparar();
  expect(r).toMatchObject({
    expedienteId: EXPEDIENTE,
    codigo: 'EXP-2026-000001',
    puedeDerivar: true,
    motivoNoPuede: null,
    desdeDerivacionId: null,
    esIngreso: true,
    revisionPendiente: true,
    areaSugerida: { id: SECRETARIA, nombre: 'Secretaría Académica' },
    avisoSugerencia: null,
    admiteVariosDestinos: false,
    finalidadesPermitidas: ['ATENCION', 'CONOCIMIENTO'],
  });
  expect(r.areasActivas).toContainEqual({
    id: SECRETARIA,
    nombre: 'Secretaría Académica',
    personalActivo: 2,
  });
  expect(r.areasActivas).toContainEqual({
    id: UNIDAD,
    nombre: 'Unidad Administrativa',
    personalActivo: 0,
  });
  expect(r.areasActivas.map((a) => a.id)).not.toContain(INACTIVA);
  expect(eventos).toHaveLength(0);
  expect(pasos).toHaveLength(0);
});

it('no ofrece como destino el área de quien deriva', async () => {
  const r = await armar().preparar();
  expect(r.areasActivas.map((a) => a.id)).not.toContain(OPERADOR.areaId);
});

it.each([
  ['fuera del catálogo', null, 'SIN_SUGERENCIA_FUERA_DE_CATALOGO'],
  ['con el área desactivada', INACTIVA, 'AREA_SUGERIDA_INACTIVA'],
])('un ingreso %s no tiene sugerencia', async (_nombre, areaDestinoId, aviso) => {
  const r = await armar({ areaDestinoId }).preparar();
  expect(r).toMatchObject({ areaSugerida: null, avisoSugerencia: aviso });
});

it('un presencial no tiene revisión pendiente', async () => {
  expect((await armar({ canal: 'PRESENCIAL' }).preparar()).revisionPendiente).toBe(false);
});

it('ya derivado: no puede, y dice por qué', async () => {
  const r = await armar({ derivadoEn: reloj.ahora() }).preparar();
  expect(r).toMatchObject({
    puedeDerivar: false,
    motivoNoPuede: 'EXPEDIENTE_YA_DERIVADO',
    esIngreso: false,
  });
});

it('un usuario de área no puede derivar un ingreso', async () => {
  const { caso } = armar();
  const r = await caso.ejecutar(EXPEDIENTE, { ...OPERADOR, rol: 'USUARIO_AREA', areaId: UNIDAD });
  expect(r).toMatchObject({ puedeDerivar: false, motivoNoPuede: 'SIN_PERMISO_DERIVAR' });
});

it('un expediente que no existe es NoEncontradoError', async () => {
  const { caso } = armar();
  await expect(
    caso.ejecutar('0192f0c0-0000-7000-8000-00000000ffff', OPERADOR),
  ).rejects.toBeInstanceOf(NoEncontradoError);
});

// T120 (historia 3): la preparación para un área.
describe('preparar desde un área', () => {
  const DESDE = '0192f0c0-0000-7000-8000-0000000000b1';
  const armarArea = (propia: Parameters<typeof derivacionRegistrada>[0]) => {
    const a = armar({ derivadoEn: reloj.ahora(), canal: 'VIRTUAL' });
    a.derivaciones.push(derivacionRegistrada(propia));
    return a;
  };

  it('con atención recibida puede derivar, indica cuál cierra y no sugiere ni revisa', async () => {
    const { caso } = armarArea({ id: DESDE, estado: 'RECIBIDA' });
    const r = await caso.ejecutar(EXPEDIENTE, SECRETARIO);
    expect(r).toMatchObject({
      puedeDerivar: true,
      motivoNoPuede: null,
      desdeDerivacionId: DESDE,
      esIngreso: false,
      revisionPendiente: false,
      areaSugerida: null,
      avisoSugerencia: null,
      admiteVariosDestinos: false,
      finalidadesPermitidas: ['ATENCION', 'CONOCIMIENTO'],
    });
    expect(r.areasActivas.map((a) => a.id)).not.toContain(SECRETARIA);
    expect(r.areasActivas.map((a) => a.id)).toContain(UNIDAD);
  });

  it('pendiente de recepción: no puede y pide confirmar la recepción', async () => {
    const { caso } = armarArea({ id: DESDE, estado: 'PENDIENTE_RECEPCION' });
    expect(await caso.ejecutar(EXPEDIENTE, SECRETARIO)).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'RECEPCION_NO_CONFIRMADA',
      desdeDerivacionId: null,
    });
  });

  it('ya derivada por su área: no puede (el área ya no tiene el expediente)', async () => {
    const { caso } = armarArea({ id: DESDE, estado: 'DERIVADA' });
    expect(await caso.ejecutar(EXPEDIENTE, SECRETARIO)).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'SIN_PERMISO_DERIVAR',
    });
  });

  it('Dirección sin derivación recibida no puede derivar', async () => {
    const { caso } = armarArea({ id: DESDE, estado: 'RECIBIDA' });
    expect(await caso.ejecutar(EXPEDIENTE, DIRECTOR)).toMatchObject({
      puedeDerivar: false,
      motivoNoPuede: 'SIN_PERMISO_DERIVAR',
    });
    const { caso: otro } = armarArea({ id: DESDE, estado: 'RECIBIDA', areaDestinoId: DIRECCION });
    expect(await otro.ejecutar(EXPEDIENTE, DIRECTOR)).toMatchObject({
      puedeDerivar: true,
      desdeDerivacionId: DESDE,
    });
  });
});
