// T044 — Plan de la consulta de conteos con volumen (007, research D6, ADR-020): EXPLAIN de la consulta
// real para el periodo de un día, un mes y un año, y REGISTRA (no asume) si el plan usa una búsqueda por
// índice sobre `recibido_en`. Es la evidencia de T047 (decisión del índice): la prueba NO falla por el
// plan que elija el planificador, solo por una consulta que no se pueda explicar o que devuelva otra cosa.
// Hasta hoy, el EXPLAIN era solo razonamiento sin verificar. El resultado se imprime en la salida y se
// copia a `specs/007-reportes-minimos/validacion.md › Rendimiento` (T046).
import { randomUUID } from 'node:crypto';
import {
  SQL_CONTEO_GLOBAL,
  SQL_CONTEO_POR_AREA,
} from '../../../src/modules/reportes/infrastructure/postgres-lectura-de-conteos.js';
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';

const FILAS = 20_000;

let base: BaseDePruebas;
let area: string;
beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  // 20 000 expedientes (años 2040 y 2041, 24 meses) con la fecha final ya repartida: el disparador
  // `expediente_protegido` rechaza un UPDATE posterior de `recibido_en`. Un año propio de esta prueba
  // para no mezclarse con las demás pruebas del archivo, que comparten la base.
  await base.superusuario.query(
    `INSERT INTO recepcion.expediente
       (codigo, anio, correlativo, canal, recibido_en, fecha_presentacion, regla_fecha_presentacion,
        tipo_tramite_id, condicion_tipo_tramite_id, condiciones, sin_voucher, clave_consulta_hash,
        clave_idempotencia, registrado_por)
     SELECT 'PLAN-2040-' || lpad(g::text, 6, '0'), 2040, g, 'PRESENCIAL', t.en,
            (t.en AT TIME ZONE 'America/Lima')::date, 'MISMA_FECHA',
            gen_random_uuid(), gen_random_uuid(),
            '{"nombreTipo":"Constancia","numeroVersion":1,"requisitos":[],"costo":0}'::jsonb,
            true, '$argon2id$v=19$m=19456,t=2,p=1$c2FsZGVwcnVlYmE$aGFzaGRlcHJ1ZWJh',
            gen_random_uuid(), gen_random_uuid()
       FROM (SELECT g, ((timestamp '2040-01-01' + (((g % 24)) * interval '1 month')
                        + (((g / 24) % 28) * interval '1 day')
                        + ((8 + (g % 10)) * interval '1 hour')) AT TIME ZONE 'America/Lima') AS en
               FROM generate_series(1, $1::int) AS g) t`,
    [FILAS],
  );
  // Un área sin derivaciones: la consulta por área se explica igual; lo que se mide es el recorrido por fecha.
  area = randomUUID();
  await base.superusuario.query('ANALYZE recepcion.expediente');
}, 300_000);
afterAll(async () => {
  await base?.cerrar();
});

async function explicar(
  sql: string,
  valores: unknown[],
): Promise<{ plan: string; nodos: string[]; conIndice: boolean; ms: number }> {
  const cliente = await base.app.connect();
  try {
    await cliente.query('BEGIN READ ONLY');
    const { rows } = await cliente.query<{ 'QUERY PLAN': Array<{ 'Execution Time'?: number }> }>(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
      valores,
    );
    await cliente.query('ROLLBACK');
    const raiz = rows[0]!['QUERY PLAN'][0]!;
    const texto = JSON.stringify(raiz);
    const nodos = [...texto.matchAll(/"Node Type":"([^"]+)"/g)].map((m) => m[1]!);
    // ¿Alguna lectura de `recepcion.expediente` por índice sobre `recibido_en`?
    const conIndice =
      /"Node Type":"(Index|Bitmap Index) (Only )?Scan"[^}]*"Index Name":"[^"]*"/.test(texto) &&
      /recibido_en/.test(texto);
    return {
      plan: texto,
      nodos,
      conIndice,
      ms: Number(raiz['Execution Time'] ?? 0),
    };
  } finally {
    cliente.release();
  }
}

const PERIODOS = [
  ['un día', crearPeriodo('DIA', '2040-06-15')],
  ['un mes', crearPeriodo('MES', '2040-06')],
  ['un año', crearPeriodo('ANIO', '2040')],
] as const;

describe(`plan de la consulta de conteos con ${FILAS} expedientes`, () => {
  test.each(PERIODOS)(
    'alcance global, %s: se puede explicar y se registra el plan',
    async (nombre, periodo) => {
      const r = await explicar(SQL_CONTEO_GLOBAL, [periodo.desde, periodo.hasta]);
      // Evidencia para T047: se imprime, no se asume.
      process.stdout.write(
        `[T044] GLOBAL ${nombre}: ${r.ms.toFixed(1)} ms; índice sobre recibido_en: ${r.conIndice ? 'SÍ' : 'NO'}; nodos: ${r.nodos.join(' > ')}\n`,
      );
      expect(r.nodos.length).toBeGreaterThan(0);
    },
  );

  test.each(PERIODOS)(
    'alcance de un área, %s: se puede explicar y se registra el plan',
    async (nombre, periodo) => {
      const r = await explicar(SQL_CONTEO_POR_AREA, [periodo.desde, periodo.hasta, area]);
      process.stdout.write(
        `[T044] ÁREA ${nombre}: ${r.ms.toFixed(1)} ms; índice sobre recibido_en: ${r.conIndice ? 'SÍ' : 'NO'}; nodos: ${r.nodos.join(' > ')}\n`,
      );
      expect(r.nodos.length).toBeGreaterThan(0);
    },
  );
});
