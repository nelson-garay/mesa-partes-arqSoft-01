// T015 — Huso de Lima con la base real (007, research D7; SC-005): un ingreso a las 23:30 de Lima cuenta
// en ese día y no en el siguiente; uno a las 00:00 de Lima cuenta en el día nuevo; el último instante de
// un mes y de un año cae en su periodo y el primero del siguiente no; una hora en UTC que cae en otro día
// de Lima se cuenta por el día de Lima. Cada prueba usa su propio año para no mezclar datos.
import { crearPeriodo, type TipoPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import { PostgresLecturaDeConteos } from '../../../src/modules/reportes/infrastructure/postgres-lectura-de-conteos.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { sembrarExpediente } from './soporte.js';

let base: BaseDePruebas;
let lectura: PostgresLecturaDeConteos;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  lectura = new PostgresLecturaDeConteos(base.app);
});
afterAll(async () => {
  await base?.cerrar();
});

const sembrar = (recibidoEn: string) => sembrarExpediente(base.superusuario, { recibidoEn });

async function cuenta(tipo: TipoPeriodo, valor: string): Promise<number> {
  const filas = await lectura.contarPorHechos(crearPeriodo(tipo, valor), { tipo: 'GLOBAL' });
  return filas.reduce((suma, f) => suma + f.cantidad, 0);
}

describe('día', () => {
  beforeAll(async () => {
    await sembrar('2040-05-10T23:30:00-05:00'); // 23:30 de Lima del 10 (ya es 11 en UTC: 04:30Z)
    await sembrar('2040-05-10T23:59:59.999-05:00'); // último milisegundo del 10
    await sembrar('2040-05-11T00:00:00-05:00'); // primer instante del 11
    await sembrar('2040-05-10T00:00:00-05:00'); // primer instante del 10 (límite incluido)
    await sembrar('2040-05-09T23:59:59.999-05:00'); // último milisegundo del 9
  });

  test('las 23:30 de Lima cuentan en ese día y no en el siguiente', async () => {
    // El día 10 tiene: 23:30, 23:59:59.999 y 00:00 del 10 → 3.
    expect(await cuenta('DIA', '2040-05-10')).toBe(3);
  });

  test('las 00:00 de Lima cuentan en el día nuevo, no en el anterior', async () => {
    expect(await cuenta('DIA', '2040-05-11')).toBe(1);
    expect(await cuenta('DIA', '2040-05-09')).toBe(1);
  });

  test('ningún ingreso se pierde ni se cuenta dos veces entre días contiguos', async () => {
    const dias = ['2040-05-09', '2040-05-10', '2040-05-11'];
    let suma = 0;
    for (const dia of dias) suma += await cuenta('DIA', dia);
    expect(suma).toBe(5);
  });
});

describe('hora en UTC que cae en otro día de Lima', () => {
  beforeAll(async () => {
    // 2041-05-12T03:00Z = 2041-05-11 22:00 en Lima: el día de Lima es el 11, no el 12.
    await sembrar('2041-05-12T03:00:00Z');
    // 2041-05-12T05:00Z = 2041-05-12 00:00 en Lima: justo el inicio del 12.
    await sembrar('2041-05-12T05:00:00Z');
    // 2041-05-12T04:59:59.999Z = 2041-05-11 23:59:59.999 en Lima.
    await sembrar('2041-05-12T04:59:59.999Z');
  });

  test('se cuenta por el día de Lima, no por el de UTC', async () => {
    expect(await cuenta('DIA', '2041-05-11')).toBe(2);
    expect(await cuenta('DIA', '2041-05-12')).toBe(1);
  });
});

describe('mes', () => {
  beforeAll(async () => {
    await sembrar('2042-05-31T23:59:59.999-05:00'); // último instante de mayo
    await sembrar('2042-06-01T00:00:00-05:00'); // primero de junio
    await sembrar('2042-05-01T00:00:00-05:00'); // primero de mayo (incluido)
    await sembrar('2042-04-30T23:59:59.999-05:00'); // último de abril
  });

  test('el último instante del mes cae en su mes y el primero del siguiente no', async () => {
    expect(await cuenta('MES', '2042-05')).toBe(2);
    expect(await cuenta('MES', '2042-06')).toBe(1);
    expect(await cuenta('MES', '2042-04')).toBe(1);
  });

  test('febrero bisiesto: el 29 cuenta en febrero y el 1 de marzo no', async () => {
    await sembrar('2044-02-29T23:30:00-05:00');
    await sembrar('2044-03-01T00:00:00-05:00');
    expect(await cuenta('MES', '2044-02')).toBe(1);
    expect(await cuenta('MES', '2044-03')).toBe(1);
    expect(await cuenta('DIA', '2044-02-29')).toBe(1);
  });
});

describe('año', () => {
  beforeAll(async () => {
    await sembrar('2050-12-31T23:30:00-05:00'); // 2051-01-01T04:30Z: en UTC ya es el año siguiente
    await sembrar('2050-12-31T23:59:59.999-05:00');
    await sembrar('2051-01-01T00:00:00-05:00');
    await sembrar('2050-01-01T00:00:00-05:00');
    await sembrar('2049-12-31T23:59:59.999-05:00');
  });

  test('el 31 de diciembre a las 23:30 de Lima cuenta en el año que termina aunque en UTC sea enero', async () => {
    expect(await cuenta('ANIO', '2050')).toBe(3);
    expect(await cuenta('ANIO', '2051')).toBe(1);
    expect(await cuenta('ANIO', '2049')).toBe(1);
  });

  test('el último día del año coincide entre el periodo de día, de mes y de año', async () => {
    expect(await cuenta('DIA', '2050-12-31')).toBe(2);
    expect(await cuenta('MES', '2050-12')).toBe(2);
  });
});

describe('independencia de la zona horaria de la sesión de la base', () => {
  test('el conteo no cambia si la sesión usa UTC: la conversión a Lima es explícita en el SQL', async () => {
    await sembrar('2060-08-20T23:30:00-05:00');
    const cliente = await base.app.connect();
    try {
      await cliente.query("SET TIME ZONE 'UTC'");
      const { rows } = await cliente.query(
        `SELECT count(*)::int AS n FROM recepcion.expediente
          WHERE recibido_en >= ($1::date)::timestamp AT TIME ZONE 'America/Lima'
            AND recibido_en <  ($2::date)::timestamp AT TIME ZONE 'America/Lima'`,
        ['2060-08-20', '2060-08-21'],
      );
      expect(rows[0].n).toBe(1);
    } finally {
      cliente.release();
    }
    expect(await cuenta('DIA', '2060-08-20')).toBe(1);
  });
});
