// T006 — Periodo (007, data-model › Periodo; research D7; aprobación G): formato por tipo, fecha real,
// año de 2000 a 2100 y rango semiabierto [desde, hasta) en hora de Lima (UTC−5 fijo, sin horario de verano).
import { crearPeriodo, instantesEnLima } from '../../../src/modules/reportes/domain/periodo.js';
import { DatosInvalidosError } from '../../../src/shared/errores.js';

describe('crearPeriodo: formatos válidos', () => {
  test('DIA = AAAA-MM-DD', () => {
    expect(crearPeriodo('DIA', '2026-12-12')).toEqual({
      tipo: 'DIA',
      valor: '2026-12-12',
      desde: '2026-12-12',
      hasta: '2026-12-13',
    });
  });
  test('MES = AAAA-MM', () => {
    expect(crearPeriodo('MES', '2026-12')).toEqual({
      tipo: 'MES',
      valor: '2026-12',
      desde: '2026-12-01',
      hasta: '2027-01-01',
    });
  });
  test('ANIO = AAAA', () => {
    expect(crearPeriodo('ANIO', '2026')).toEqual({
      tipo: 'ANIO',
      valor: '2026',
      desde: '2026-01-01',
      hasta: '2027-01-01',
    });
  });
});

describe('crearPeriodo: límites del rango (semiabierto)', () => {
  test.each([
    ['DIA', '2026-12-31', '2026-12-31', '2027-01-01'],
    ['DIA', '2026-01-31', '2026-01-31', '2026-02-01'],
    ['DIA', '2026-02-28', '2026-02-28', '2026-03-01'],
    ['DIA', '2024-02-28', '2024-02-28', '2024-02-29'],
    ['DIA', '2024-02-29', '2024-02-29', '2024-03-01'],
    ['MES', '2026-02', '2026-02-01', '2026-03-01'],
    ['MES', '2024-02', '2024-02-01', '2024-03-01'], // bisiesto: febrero tiene 29 días
    ['MES', '2026-01', '2026-01-01', '2026-02-01'],
    ['MES', '2026-12', '2026-12-01', '2027-01-01'],
    ['ANIO', '2026', '2026-01-01', '2027-01-01'],
    ['ANIO', '2024', '2024-01-01', '2025-01-01'],
    ['ANIO', '2100', '2100-01-01', '2101-01-01'],
  ] as const)('%s %s → [%s, %s)', (tipo, valor, desde, hasta) => {
    const p = crearPeriodo(tipo, valor);
    expect(p.desde).toBe(desde);
    expect(p.hasta).toBe(hasta);
  });

  test('un mes bisiesto y uno común difieren en un día en la cantidad de días del rango', () => {
    const dias = (tipo: 'MES', valor: string) => {
      const p = crearPeriodo(tipo, valor);
      return (Date.parse(`${p.hasta}T00:00:00Z`) - Date.parse(`${p.desde}T00:00:00Z`)) / 86_400_000;
    };
    expect(dias('MES', '2024-02')).toBe(29);
    expect(dias('MES', '2026-02')).toBe(28);
  });
});

describe('crearPeriodo: año de 2000 a 2100 (aprobación G)', () => {
  test.each([
    ['ANIO', '2000'],
    ['ANIO', '2100'],
    ['MES', '2000-01'],
    ['MES', '2100-12'],
    ['DIA', '2000-01-01'],
    ['DIA', '2100-12-31'],
  ] as const)('%s %s se acepta (límites incluidos)', (tipo, valor) => {
    expect(() => crearPeriodo(tipo, valor)).not.toThrow();
  });

  test.each([
    ['ANIO', '1999'],
    ['ANIO', '2101'],
    ['MES', '1999-12'],
    ['MES', '2101-01'],
    ['DIA', '1999-12-31'],
    ['DIA', '2101-01-01'],
  ] as const)('%s %s se rechaza', (tipo, valor) => {
    expect(() => crearPeriodo(tipo, valor)).toThrow(DatosInvalidosError);
  });
});

describe('crearPeriodo: valores inválidos', () => {
  test.each([
    ['DIA', '2026-02-30'], // día inexistente
    ['DIA', '2026-02-29'], // 2026 no es bisiesto
    ['DIA', '2023-04-31'],
    ['DIA', '2026-13-01'],
    ['DIA', '2026-00-10'],
    ['DIA', '2026-12-00'],
    ['MES', '2026-13'],
    ['MES', '2026-00'],
    ['ANIO', '0000'],
  ] as const)('%s %s: fecha que no existe', (tipo, valor) => {
    expect(() => crearPeriodo(tipo, valor)).toThrow(DatosInvalidosError);
  });

  test.each([
    ['DIA', ''],
    ['MES', ''],
    ['ANIO', ''],
    ['DIA', ' 2026-12-12'],
    ['DIA', '2026-12-12 '],
    ['MES', '2026-12 '],
    ['ANIO', ' 2026'],
    ['ANIO', '2026 '],
    ['ANIO', '2026\n'],
  ] as const)('%s con vacío o con relleno (%j) se rechaza', (tipo, valor) => {
    expect(() => crearPeriodo(tipo, valor)).toThrow(DatosInvalidosError);
  });

  test.each([
    ['DIA', '2026-12'], // el valor de un mes con el tipo día
    ['DIA', '2026'],
    ['MES', '2026-12-12'],
    ['MES', '2026'],
    ['ANIO', '2026-12'],
    ['ANIO', '26'],
    ['ANIO', '02026'],
    ['DIA', '2026-1-1'],
    ['DIA', '2026/12/12'],
    ['DIA', '12-12-2026'],
    ['MES', '2026-1'],
    ['ANIO', '2026.0'],
    ['ANIO', 'dos mil'],
    ['ANIO', '+2026'],
    ['ANIO', '٢٠٢٦'], // dígitos no ASCII
  ] as const)('%s %j: formato que no corresponde al tipo', (tipo, valor) => {
    expect(() => crearPeriodo(tipo, valor)).toThrow(DatosInvalidosError);
  });

  test('un tipo desconocido se rechaza', () => {
    expect(() => crearPeriodo('SEMANA' as never, '2026')).toThrow(DatosInvalidosError);
  });

  test('el error nombra el campo `valor`', () => {
    try {
      crearPeriodo('DIA', '2026-02-30');
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect((error as DatosInvalidosError).errores[0]?.campo).toBe('valor');
    }
  });
});

describe('instantesEnLima: el rango semiabierto en hora de Lima (UTC−5)', () => {
  const lima = (texto: string) => new Date(`${texto}-05:00`);

  test('un día va de las 00:00 de Lima del día a las 00:00 de Lima del siguiente', () => {
    const { desde, hasta } = instantesEnLima(crearPeriodo('DIA', '2026-12-12'));
    expect(desde.toISOString()).toBe('2026-12-12T05:00:00.000Z');
    expect(hasta.toISOString()).toBe('2026-12-13T05:00:00.000Z');
  });

  test('las 23:59:59.999 de Lima están dentro del día y las 00:00:00 siguientes ya no', () => {
    const { desde, hasta } = instantesEnLima(crearPeriodo('DIA', '2026-12-12'));
    const dentro = lima('2026-12-12T23:59:59.999');
    const fuera = lima('2026-12-13T00:00:00.000');
    expect(dentro >= desde && dentro < hasta).toBe(true);
    expect(fuera >= desde && fuera < hasta).toBe(false);
    expect(lima('2026-12-12T00:00:00.000') >= desde).toBe(true); // el inicio se incluye
    expect(lima('2026-12-11T23:59:59.999') >= desde).toBe(false);
  });

  test('un ingreso a las 23:30 de Lima del 31 de diciembre es del año que termina aunque en UTC ya sea enero', () => {
    const ingreso = lima('2026-12-31T23:30:00.000'); // 2027-01-01T04:30Z
    expect(ingreso.toISOString()).toBe('2027-01-01T04:30:00.000Z');
    const anio2026 = instantesEnLima(crearPeriodo('ANIO', '2026'));
    const anio2027 = instantesEnLima(crearPeriodo('ANIO', '2027'));
    expect(ingreso >= anio2026.desde && ingreso < anio2026.hasta).toBe(true);
    expect(ingreso >= anio2027.desde && ingreso < anio2027.hasta).toBe(false);
  });

  test('el fin de un mes y el fin de un año son el inicio del siguiente (sin huecos ni solapes)', () => {
    const dic = instantesEnLima(crearPeriodo('MES', '2026-12'));
    const ene = instantesEnLima(crearPeriodo('MES', '2027-01'));
    expect(dic.hasta.getTime()).toBe(ene.desde.getTime());
    const a26 = instantesEnLima(crearPeriodo('ANIO', '2026'));
    const a27 = instantesEnLima(crearPeriodo('ANIO', '2027'));
    expect(a26.hasta.getTime()).toBe(a27.desde.getTime());
  });

  test('febrero bisiesto dura 29 días en horas de Lima y el día 29 existe', () => {
    const feb = instantesEnLima(crearPeriodo('MES', '2024-02'));
    expect((feb.hasta.getTime() - feb.desde.getTime()) / 3_600_000).toBe(29 * 24);
    const d29 = instantesEnLima(crearPeriodo('DIA', '2024-02-29'));
    expect(d29.hasta.getTime()).toBe(feb.hasta.getTime());
  });

  test('todos los días tienen 24 horas: Lima no tiene horario de verano', () => {
    for (const dia of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) {
      const { desde, hasta } = instantesEnLima(crearPeriodo('DIA', dia));
      expect((hasta.getTime() - desde.getTime()) / 3_600_000).toBe(24);
    }
  });
});
