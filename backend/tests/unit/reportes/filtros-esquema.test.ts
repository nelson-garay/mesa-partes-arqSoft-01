// T024 — Esquema de entrada de `GET /reportes/expedientes` (007, data-model › Periodo y Alcance; FR-015,
// aprobación G). Estricto: `periodo` obligatorio con `valor` coherente, `estado` opcional con los cuatro
// valores, `areaId` uuid, campos desconocidos rechazados y año de 2000 a 2100.
import { esquemaFiltrosReporte } from '../../../src/modules/reportes/presentation/reportes.schemas.js';

const UUID = '0193a5c2-0000-7000-8000-00000000000a';

const ok = (entrada: unknown) => esquemaFiltrosReporte.safeParse(entrada);
const camposConError = (entrada: unknown): string[] => {
  const r = ok(entrada);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
};

describe('entradas válidas', () => {
  test.each([
    [{ periodo: 'DIA', valor: '2026-12-12' }],
    [{ periodo: 'MES', valor: '2026-12' }],
    [{ periodo: 'ANIO', valor: '2026' }],
    [{ periodo: 'MES', valor: '2026-12', estado: 'ARCHIVADO' }],
    [{ periodo: 'MES', valor: '2026-12', areaId: UUID }],
    [{ periodo: 'ANIO', valor: '2000' }],
    [{ periodo: 'ANIO', valor: '2100' }],
  ])('%j', (entrada) => {
    expect(ok(entrada).success).toBe(true);
  });

  test('devuelve el Periodo calculado, con su rango, y nulos donde no hay filtro', () => {
    const r = ok({ periodo: 'MES', valor: '2026-12' });
    expect(r.success && r.data).toEqual({
      periodo: { tipo: 'MES', valor: '2026-12', desde: '2026-12-01', hasta: '2027-01-01' },
      estado: null,
      areaId: null,
    });
  });

  test('devuelve `estado` y `areaId` cuando vienen', () => {
    const r = ok({ periodo: 'DIA', valor: '2026-12-12', estado: 'EN_TRAMITE', areaId: UUID });
    expect(r.success && r.data).toMatchObject({ estado: 'EN_TRAMITE', areaId: UUID });
  });

  test.each(['RECIBIDO', 'EN_TRAMITE', 'RESPONDIDO', 'ARCHIVADO'])('estado %s', (estado) => {
    expect(ok({ periodo: 'ANIO', valor: '2026', estado }).success).toBe(true);
  });
});

describe('`periodo` y `valor` son obligatorios', () => {
  test('sin nada', () => {
    expect(ok({}).success).toBe(false);
    expect(camposConError({})).toEqual(expect.arrayContaining(['periodo', 'valor']));
  });
  test('sin periodo', () => {
    expect(camposConError({ valor: '2026' })).toContain('periodo');
  });
  test('sin valor', () => {
    expect(camposConError({ periodo: 'ANIO' })).toContain('valor');
  });
});

describe('`valor` coherente con `periodo`', () => {
  test.each([
    ['DIA', '2026-12'],
    ['DIA', '2026'],
    ['MES', '2026-12-12'],
    ['MES', '2026'],
    ['ANIO', '2026-12'],
    ['ANIO', '26'],
    ['DIA', '2026-02-30'],
    ['DIA', '2026-13-01'],
    ['MES', '2026-13'],
    ['DIA', ''],
    ['DIA', ' 2026-12-12'],
    ['ANIO', '2026 '],
  ])('%s con %j se rechaza y el error es del campo `valor`', (periodo, valor) => {
    expect(ok({ periodo, valor }).success).toBe(false);
    expect(camposConError({ periodo, valor })).toContain('valor');
  });

  test('un tipo de periodo desconocido se rechaza', () => {
    expect(ok({ periodo: 'SEMANA', valor: '2026' }).success).toBe(false);
    expect(camposConError({ periodo: 'SEMANA', valor: '2026' })).toContain('periodo');
  });
});

describe('año de 2000 a 2100 (FR-015, aprobación G)', () => {
  test.each([
    ['ANIO', '1999'],
    ['ANIO', '2101'],
    ['MES', '1999-12'],
    ['MES', '2101-01'],
    ['DIA', '1999-12-31'],
    ['DIA', '2101-01-01'],
  ])('%s %s se rechaza', (periodo, valor) => {
    expect(ok({ periodo, valor }).success).toBe(false);
  });

  test('un periodo futuro dentro del rango es válido (devolverá ceros)', () => {
    expect(ok({ periodo: 'ANIO', valor: '2099' }).success).toBe(true);
  });
});

describe('`estado` opcional con los cuatro valores', () => {
  test.each(['ATENDIDO', 'OBSERVADO', 'PENDIENTES', 'recibido', '', 'RECIBIDO,ARCHIVADO'])(
    '«%s» se rechaza (no hay estado «Atendido» ni «Observado»; «pendientes» no es un estado)',
    (estado) => {
      expect(ok({ periodo: 'ANIO', valor: '2026', estado }).success).toBe(false);
      expect(camposConError({ periodo: 'ANIO', valor: '2026', estado })).toContain('estado');
    },
  );
});

describe('`areaId` es un uuid', () => {
  test.each(['', 'abc', '123', 'no-es-un-uuid', `${UUID}x`, '0193a5c2-0000-7000-8000'])(
    '«%s» se rechaza',
    (areaId) => {
      expect(ok({ periodo: 'ANIO', valor: '2026', areaId }).success).toBe(false);
      expect(camposConError({ periodo: 'ANIO', valor: '2026', areaId })).toContain('areaId');
    },
  );
});

describe('estricto: campos desconocidos rechazados', () => {
  test.each([
    [{ periodo: 'ANIO', valor: '2026', atendidos: 'true' }],
    [{ periodo: 'ANIO', valor: '2026', codigo: 'EXP-2026-000001' }],
    [{ periodo: 'ANIO', valor: '2026', pagina: '1' }],
    [{ periodo: 'ANIO', valor: '2026', rol: 'ADMINISTRADOR_SISTEMA' }],
    [{ periodo: 'ANIO', valor: '2026', alcance: 'GLOBAL' }],
  ])('%j', (entrada) => {
    expect(ok(entrada).success).toBe(false);
  });

  test('un parámetro repetido (llega como arreglo) se rechaza', () => {
    expect(ok({ periodo: ['ANIO', 'MES'], valor: '2026' }).success).toBe(false);
    expect(ok({ periodo: 'ANIO', valor: ['2026', '2025'] }).success).toBe(false);
    expect(ok({ periodo: 'ANIO', valor: '2026', estado: ['ARCHIVADO', 'RECIBIDO'] }).success).toBe(
      false,
    );
  });
});
