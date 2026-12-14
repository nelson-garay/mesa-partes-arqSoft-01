// T011 — crearCondicionObservado con PostgreSQL real (ADR-028, FR-008): «observado» se deduce de que
// exista una observación sin subsanación; hasta 50 ids en una sola consulta. Escrita, sin correr.
import { randomUUID } from 'node:crypto';
import { crearCondicionObservado } from '../../../src/modules/observaciones/index.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';

let base: BaseDePruebas;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
});
afterAll(async () => {
  await base?.cerrar();
});

let n = 0;
async function observacion(expedienteId: string, numero = 1): Promise<string> {
  n += 1;
  const { rows } = await base.superusuario.query(
    `INSERT INTO observaciones.observacion
       (expediente_id, expediente_codigo, numero, motivo, area_id, area_nombre, responsable_id,
        responsable_rol, clave_idempotencia)
     VALUES ($1, $2, $3, 'Falta el DNI.', $4, 'Secretaría Académica', $5, 'USUARIO_AREA', $6)
     RETURNING id`,
    [
      expedienteId,
      `EXP-2026-${String(n).padStart(6, '0')}`,
      numero,
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ],
  );
  return (rows[0] as { id: string }).id;
}

const subsanar = (observacionId: string, expedienteId: string) =>
  base.superusuario.query(
    `INSERT INTO observaciones.subsanacion (observacion_id, expediente_id, clave_idempotencia)
     VALUES ($1, $2, $3)`,
    [observacionId, expedienteId, randomUUID()],
  );

describe('observadosEntre', () => {
  test('sin ids devuelve un conjunto vacío sin consultar', async () => {
    const condicion = crearCondicionObservado({
      query: () => Promise.reject(new Error('no debe consultar')),
    } as never);
    expect(await condicion.observadosEntre([])).toEqual(new Set());
  });

  test('marca solo los expedientes con una observación vigente', async () => {
    const condicion = crearCondicionObservado(base.app);
    const vigente = randomUUID();
    const subsanado = randomUUID();
    const nunca = randomUUID();
    await observacion(vigente);
    const o = await observacion(subsanado);
    await subsanar(o, subsanado);
    expect(await condicion.observadosEntre([vigente, subsanado, nunca])).toEqual(
      new Set([vigente]),
    );
  });

  test('un expediente vuelve a estar observado con su segunda observación', async () => {
    const condicion = crearCondicionObservado(base.app);
    const e = randomUUID();
    const primera = await observacion(e, 1);
    await subsanar(primera, e);
    expect((await condicion.observadosEntre([e])).has(e)).toBe(false);
    await observacion(e, 2);
    expect((await condicion.observadosEntre([e])).has(e)).toBe(true);
  });

  test('50 ids en una sola consulta', async () => {
    const condicion = crearCondicionObservado(base.app);
    const ids = Array.from({ length: 50 }, () => randomUUID());
    for (const id of ids.slice(0, 5)) await observacion(id);
    let consultas = 0;
    const original = base.app.query.bind(base.app);
    const espia = {
      query: (...args: unknown[]) => {
        consultas += 1;
        return (original as (...a: unknown[]) => unknown)(...args);
      },
    };
    const r = await crearCondicionObservado(espia as never).observadosEntre(ids);
    expect(r.size).toBe(5);
    expect(consultas).toBe(1);
    expect(await condicion.observadosEntre(ids)).toEqual(r);
  });
});
