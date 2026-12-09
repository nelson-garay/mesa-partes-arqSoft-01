// T069: lo que necesita el diálogo de derivar (FR-002, FR-003, H1-E1 a E5). No registra nada.
import { PrepararDerivacionUseCase } from '../../../src/modules/derivacion/application/preparar-derivacion.use-case.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import { NoEncontradoError } from '../../../src/shared/errores.js';
import {
  armarPuertos,
  EXPEDIENTE,
  INACTIVA,
  OPERADOR,
  reloj,
  SECRETARIA,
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
