// T016 — Solo lectura con la base real (007, ADR-019): dentro de la transacción del reporte un
// INSERT/UPDATE falla por `READ ONLY`; los privilegios del rol `app_mesa_partes` sobre las cuatro tablas
// son idénticos antes y después de la consulta (sin GRANT nuevo); no existe el esquema `reportes` ni un
// rol propio de reportes.
import type pg from 'pg';
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import { PostgresLecturaDeConteos } from '../../../src/modules/reportes/infrastructure/postgres-lectura-de-conteos.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { sembrarExpediente } from './soporte.js';

const READ_ONLY_SQL_TRANSACTION = '25006';

let base: BaseDePruebas;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  await sembrarExpediente(base.superusuario, {
    recibidoEn: '2035-03-03T10:00:00-05:00',
    derivaciones: [{}],
  });
});
afterAll(async () => {
  await base?.cerrar();
});

const TABLAS = [
  ['recepcion', 'expediente'],
  ['derivacion', 'archivo_expediente'],
  ['respuestas', 'respuesta'],
  ['derivacion', 'derivacion'],
] as const;

/** Privilegios de tabla y de columna del rol de la aplicación sobre las cuatro tablas, ordenados. */
async function privilegios(): Promise<string[]> {
  const filtro = TABLAS.map(([e, t]) => `(table_schema = '${e}' AND table_name = '${t}')`).join(
    ' OR ',
  );
  const tablas = await base.superusuario.query<{ r: string }>(
    `SELECT table_schema || '.' || table_name || ':' || privilege_type AS r
       FROM information_schema.role_table_grants
      WHERE grantee = 'app_mesa_partes' AND (${filtro})`,
  );
  const columnas = await base.superusuario.query<{ r: string }>(
    `SELECT table_schema || '.' || table_name || '.' || column_name || ':' || privilege_type AS r
       FROM information_schema.column_privileges
      WHERE grantee = 'app_mesa_partes' AND (${filtro})`,
  );
  return [...tablas.rows, ...columnas.rows].map((f) => f.r).sort();
}

/** Un pool que, justo antes de la consulta del reporte, intenta escribir EN LA MISMA conexión y transacción. */
function poolQueIntentaEscribir(intentos: Array<{ sentencia: string; codigo: string }>) {
  const sentencias: Array<[string, string]> = [
    [
      'INSERT',
      `INSERT INTO recepcion.expediente
         (codigo, anio, correlativo, canal, recibido_en, fecha_presentacion, regla_fecha_presentacion,
          clase_documento, asunto, sin_voucher, clave_consulta_hash, clave_idempotencia, registrado_por)
       VALUES ('EXP-9999-000001', 9999, 1, 'PRESENCIAL', now(), '2026-12-02', 'MISMA_FECHA',
               'OFICIO', 'Asunto de prueba', true, '$argon2id$x', gen_random_uuid(), gen_random_uuid())`,
    ],
    ['UPDATE', `UPDATE derivacion.derivacion SET archivada_en = now()`],
    ['DELETE', `DELETE FROM respuestas.respuesta`],
    ['CREATE', `CREATE TABLE recepcion.intruso (x int)`],
  ];
  return {
    async connect() {
      const real: pg.PoolClient = await base.app.connect();
      return {
        release: () => real.release(),
        async query(sql: string, valores?: unknown[]) {
          if (sql.startsWith('SELECT')) {
            for (const [nombre, intento] of sentencias) {
              await real.query('SAVEPOINT intento');
              try {
                await real.query(intento);
                intentos.push({ sentencia: nombre, codigo: 'SIN_ERROR' });
              } catch (error) {
                intentos.push({
                  sentencia: nombre,
                  codigo: (error as { code?: string }).code ?? '?',
                });
                await real.query('ROLLBACK TO SAVEPOINT intento');
              }
            }
          }
          return real.query(sql, valores);
        },
      };
    },
  };
}

describe('la transacción del reporte es de solo lectura', () => {
  test('dentro de la misma transacción, INSERT, UPDATE, DELETE y CREATE fallan por READ ONLY (25006)', async () => {
    const intentos: Array<{ sentencia: string; codigo: string }> = [];
    const lectura = new PostgresLecturaDeConteos(poolQueIntentaEscribir(intentos) as never);
    const filas = await lectura.contarPorHechos(crearPeriodo('DIA', '2035-03-03'), {
      tipo: 'GLOBAL',
    });
    expect(filas).toHaveLength(1); // la lectura sigue funcionando
    expect(intentos.map((i) => i.sentencia)).toEqual(['INSERT', 'UPDATE', 'DELETE', 'CREATE']);
    for (const i of intentos) expect(i.codigo).toBe(READ_ONLY_SQL_TRANSACTION);
  });

  test('nada se escribió: ni el expediente intruso ni la tabla nueva existen', async () => {
    const { rows: e } = await base.superusuario.query(
      "SELECT 1 FROM recepcion.expediente WHERE codigo = 'EXP-9999-000001'",
    );
    expect(e).toHaveLength(0);
    const { rows: t } = await base.superusuario.query(
      "SELECT 1 FROM information_schema.tables WHERE table_name = 'intruso'",
    );
    expect(t).toHaveLength(0);
  });

  test('la conexión vuelve al pool sin transacción abierta (el COMMIT se hizo y el READ ONLY no se filtra al pool)', async () => {
    const lectura = new PostgresLecturaDeConteos(base.app);
    await lectura.contarPorHechos(crearPeriodo('ANIO', '2035'), { tipo: 'GLOBAL' });
    const cliente = await base.app.connect();
    try {
      const { rows } = await cliente.query(
        "SELECT current_setting('transaction_read_only') AS solo_lectura",
      );
      expect(rows[0].solo_lectura).toBe('off');
    } finally {
      cliente.release();
    }
  });

  test('si la consulta falla, se deshace y la conexión queda utilizable', async () => {
    const lectura = new PostgresLecturaDeConteos(base.app);
    await expect(
      lectura.contarPorHechos(crearPeriodo('DIA', '2035-03-03'), {
        tipo: 'AREA',
        areaId: 'esto-no-es-un-uuid',
      }),
    ).rejects.toThrow();
    const filas = await lectura.contarPorHechos(crearPeriodo('DIA', '2035-03-03'), {
      tipo: 'GLOBAL',
    });
    expect(filas).toHaveLength(1);
  });
});

describe('sin permisos nuevos (ADR-019)', () => {
  test('los privilegios de app_mesa_partes sobre las cuatro tablas son idénticos antes y después', async () => {
    const antes = await privilegios();
    expect(antes.length).toBeGreaterThan(0);
    const lectura = new PostgresLecturaDeConteos(base.app);
    await lectura.contarPorHechos(crearPeriodo('ANIO', '2035'), { tipo: 'GLOBAL' });
    await lectura.contarPorHechos(crearPeriodo('MES', '2035-03'), {
      tipo: 'AREA',
      areaId: '0193a5c2-0000-7000-8000-0000000000a1',
    });
    expect(await privilegios()).toEqual(antes);
  });

  test('el rol de la aplicación puede leer las cuatro tablas (SELECT existente) y no tiene DELETE en ninguna', async () => {
    const privs = await privilegios();
    for (const [esquema, tabla] of TABLAS) {
      expect(privs).toContain(`${esquema}.${tabla}:SELECT`);
      expect(privs).not.toContain(`${esquema}.${tabla}:DELETE`);
    }
  });

  test('no existe el esquema `reportes` ni un rol propio de reportes', async () => {
    const { rows: esquema } = await base.superusuario.query(
      "SELECT 1 FROM pg_namespace WHERE nspname = 'reportes'",
    );
    expect(esquema).toHaveLength(0);
    const { rows: roles } = await base.superusuario.query(
      "SELECT rolname FROM pg_roles WHERE rolname ILIKE '%reporte%'",
    );
    expect(roles).toHaveLength(0);
  });

  test('la 007 no creó tablas: ninguna tabla con «reporte» en su nombre', async () => {
    const { rows } = await base.superusuario.query(
      "SELECT table_schema, table_name FROM information_schema.tables WHERE table_name ILIKE '%reporte%'",
    );
    expect(rows).toEqual([]);
  });
});
