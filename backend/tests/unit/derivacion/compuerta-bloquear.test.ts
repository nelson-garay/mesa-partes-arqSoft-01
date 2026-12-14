// T007 — `bloquear(expedienteId)` de la compuerta de Derivación (H5, ADR-027): cambio aditivo. Toma el
// mismo bloqueo `derivacion:<id>` sin necesitar un área y devuelve `{ archivado }`. Sin editar
// `compuerta-expediente.test.ts`.
import { crearCompuertaExpediente } from '../../../src/modules/derivacion/infrastructure/postgres-compuerta-expediente.js';
import { almacenTransaccion } from '../../../src/shared/db/pool.js';

describe('crearCompuertaExpediente › bloquear', () => {
  it('falla fuera de una unidad de trabajo, sin tocar la base', async () => {
    const pool = { query: () => Promise.reject(new Error('no debe consultar')) };
    const compuerta = crearCompuertaExpediente(pool as never);
    await expect(compuerta.bloquear('e')).rejects.toThrow(/unidad de trabajo/);
  });

  it('toma el bloqueo derivacion:<id> y lee la marca de archivado dentro de la transacción', async () => {
    const consultas: Array<{ sql: string; parametros: unknown[] | undefined }> = [];
    const cliente = {
      query: async (sql: string, parametros?: unknown[]) => {
        consultas.push({ sql, parametros });
        return { rows: sql.includes('EXISTS') ? [{ archivado: true }] : [] };
      },
    };
    const compuerta = crearCompuertaExpediente({
      query: () => Promise.reject(new Error('x')),
    } as never);
    const r = await almacenTransaccion.run({ cliente } as never, () => compuerta.bloquear('exp-1'));
    expect(r).toEqual({ archivado: true });
    expect(consultas[0]!.sql).toMatch(/pg_advisory_xact_lock/);
    expect(consultas[0]!.sql).toMatch(/'derivacion:'/);
    expect(consultas[0]!.parametros).toEqual(['exp-1']);
    expect(consultas[1]!.parametros).toEqual(['exp-1']);
  });

  it('un expediente sin derivaciones archivadas devuelve archivado=false', async () => {
    const cliente = {
      query: async (sql: string) => ({
        rows: sql.includes('EXISTS') ? [{ archivado: false }] : [],
      }),
    };
    const compuerta = crearCompuertaExpediente({} as never);
    expect(
      await almacenTransaccion.run({ cliente } as never, () => compuerta.bloquear('e')),
    ).toEqual({
      archivado: false,
    });
  });
});
