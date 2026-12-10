// T021 — crearConsultaAcceso sin base de datos: usa la transacción abierta si la hay (ADR-011) y
// traduce las filas a la regla de acceso. El SQL se comprueba contra PostgreSQL en
// tests/integration/derivacion/consulta-acceso.test.ts.
import type pg from 'pg';
import { crearConsultaAcceso } from '../../../src/modules/derivacion/index.js';
import { almacenTransaccion } from '../../../src/shared/db/pool.js';

const EXPEDIENTE = '0193a5c2-0000-7000-8000-0000000000e1';
const AREA = '0193a5c2-0000-7000-8000-0000000000a1';

function clienteFalso(filas: unknown[]) {
  const consultas: { sql: string; parametros: unknown[] }[] = [];
  return {
    consultas,
    async query(sql: string, parametros: unknown[]) {
      consultas.push({ sql, parametros });
      return { rows: filas };
    },
  };
}

const consultaSobre = (cliente: ReturnType<typeof clienteFalso>) =>
  crearConsultaAcceso(cliente as unknown as pg.Pool);

test('accesoDeArea consulta solo las vigentes del área sobre el expediente', async () => {
  const cliente = clienteFalso([{ finalidad: 'ATENCION' }]);
  const acceso = await consultaSobre(cliente).accesoDeArea(EXPEDIENTE, AREA);
  expect(acceso).toMatchObject({ datos: true, voucher: true, motivo: 'DERIVACION_VIGENTE' });
  expect(cliente.consultas[0]!.parametros).toEqual([EXPEDIENTE, AREA]);
  expect(cliente.consultas[0]!.sql).toMatch(/estado IN \('PENDIENTE_RECEPCION', ?'RECIBIDA'\)/);
});

test('tieneDerivacionVigente es falso sin filas y verdadero con alguna', async () => {
  expect(await consultaSobre(clienteFalso([])).tieneDerivacionVigente(EXPEDIENTE, AREA)).toBe(
    false,
  );
  const con = clienteFalso([{ finalidad: 'CONOCIMIENTO' }]);
  expect(await consultaSobre(con).tieneDerivacionVigente(EXPEDIENTE, AREA)).toBe(true);
});

test('contarPendientesDeAccion devuelve el número de la base', async () => {
  const cliente = clienteFalso([{ total: 3 }]);
  expect(await consultaSobre(cliente).contarPendientesDeAccion(AREA)).toBe(3);
  expect(cliente.consultas[0]!.parametros).toEqual([AREA]);
});

test('dentro de una transacción usa su cliente, no el pool', async () => {
  const pool = clienteFalso([]);
  const transaccion = clienteFalso([{ total: 1 }]);
  const consulta = consultaSobre(pool);
  const total = await almacenTransaccion.run(
    { cliente: transaccion as unknown as pg.PoolClient, alConfirmar: [] },
    () => consulta.contarPendientesDeAccion(AREA),
  );
  expect(total).toBe(1);
  expect(pool.consultas).toHaveLength(0);
});
