// T082 — Bandeja y enviados con el archivo (005; research D5; FR-025): con expedientes no archivados
// dan los mismos resultados y conteos; los archivados no figuran; y con 20 000 derivaciones sembradas
// los índices parciales nuevos (`archivada_en IS NULL`) pueden atender las consultas.
import { randomUUID } from 'node:crypto';
import { iniciarEscenarioConsulta, type EscenarioConsulta } from '../consulta/soporte.js';
import { archivar, bandejaArea, enviadosArea } from '../soporte/personal.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const codigos = (res: { body: { elementos: Array<{ expedienteCodigo: string }> } }) =>
  res.body.elementos.map((x) => x.expedienteCodigo);

test('sin archivados, la bandeja y los enviados dan lo mismo que en 003', async () => {
  const a = await e.ingreso();
  await e.derivarYRecibir(a.id);
  const b = await e.ingreso();
  await e.derivarYRecibir(b.id);
  const bandeja = await bandejaArea(e.secretaria, { vista: 'PENDIENTES', tamanoPagina: 50 });
  expect(codigos(bandeja)).toEqual(expect.arrayContaining([a.codigo, b.codigo]));
  const enviados = await enviadosArea(e.operador, { tamanoPagina: 50 });
  expect(codigos(enviados)).toEqual(expect.arrayContaining([a.codigo, b.codigo]));
  expect(bandeja.body.total).toBe(bandeja.body.elementos.length);
});

test('los archivados no figuran en la bandeja (ninguna vista) ni en enviados, y los conteos bajan', async () => {
  const a = await e.ingreso();
  await e.derivarYRecibir(a.id);
  const b = await e.ingreso();
  await e.derivarYRecibir(b.id);
  const antes = (await bandejaArea(e.secretaria, { vista: 'TODAS', tamanoPagina: 50 })).body.total;
  const enviadosAntes = (await enviadosArea(e.operador, { tamanoPagina: 50 })).body.total;

  expect((await archivar(e.secretaria, a.id)).status).toBe(201);

  for (const vista of ['PENDIENTES', 'TODAS']) {
    const res = await bandejaArea(e.secretaria, { vista, tamanoPagina: 50 });
    expect(codigos(res)).not.toContain(a.codigo);
    expect(codigos(res)).toContain(b.codigo);
  }
  expect((await bandejaArea(e.secretaria, { vista: 'TODAS', tamanoPagina: 50 })).body.total).toBe(
    antes - 1,
  );
  const enviados = await enviadosArea(e.operador, { tamanoPagina: 50 });
  expect(codigos(enviados)).not.toContain(a.codigo);
  expect(codigos(enviados)).toContain(b.codigo);
  expect(enviados.body.total).toBe(enviadosAntes - 1);
});

describe('con 20 000 derivaciones sembradas, los índices parciales atienden las consultas', () => {
  const q = () => e.base.superusuario;

  beforeAll(async () => {
    const usuario = randomUUID();
    const origen = randomUUID();
    await q().query(
      `WITH areas AS (SELECT gen_random_uuid() AS id FROM generate_series(1, 20)),
            filas AS (
              SELECT row_number() OVER () AS n, a.id AS destino
                FROM generate_series(1, 1000) g CROSS JOIN areas a),
            ops AS (
              INSERT INTO derivacion.operacion (tipo, usuario_id, clave_idempotencia)
              SELECT 'DERIVACION', $1::uuid, gen_random_uuid() FROM filas
              RETURNING id)
       INSERT INTO derivacion.derivacion
         (operacion_id, expediente_id, expediente_codigo, area_origen_id, area_destino_id,
          responsable_id, responsable_rol, responsable_area_id, indicaciones, finalidad, creada_en)
       SELECT o.id, gen_random_uuid(), 'EXP-2026-' || lpad(f.n::text, 6, '0'), $2::uuid, f.destino,
              $1::uuid, 'OPERADOR_MESA_PARTES', $2::uuid, 'Para su atención', 'ATENCION',
              now() - (f.n || ' seconds')::interval
         FROM (SELECT id, row_number() OVER () AS rn FROM ops) o
         JOIN (SELECT *, row_number() OVER () AS rn FROM filas) f ON f.rn = o.rn`,
      [usuario, origen],
    );
    // La mitad queda archivada (solo la marca; nada más cambia).
    await q().query(
      `UPDATE derivacion.derivacion SET archivada_en = now()
        WHERE expediente_codigo ~ '[02468]$' AND area_origen_id = $1`,
      [origen],
    );
    await q().query('ANALYZE derivacion.derivacion');
  }, 120_000);

  async function plan(sql: string, parametros: unknown[]): Promise<string> {
    const cliente = await q().connect();
    try {
      await cliente.query('BEGIN');
      // Que el plan dependa del índice, no del tamaño de la tabla de pruebas.
      await cliente.query('SET LOCAL enable_seqscan = off');
      const { rows } = await cliente.query(`EXPLAIN (FORMAT JSON) ${sql}`, parametros);
      await cliente.query('ROLLBACK');
      return JSON.stringify(rows[0]['QUERY PLAN']);
    } finally {
      cliente.release();
    }
  }

  test('la bandeja usa derivacion_bandeja_vigente', async () => {
    const texto = await plan(
      `SELECT * FROM derivacion.derivacion
        WHERE area_destino_id = (SELECT area_destino_id FROM derivacion.derivacion LIMIT 1)
          AND archivada_en IS NULL AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')
          AND (finalidad = 'ATENCION') ORDER BY creada_en, id LIMIT 20`,
      [],
    );
    expect(texto).toContain('derivacion_bandeja_vigente');
  });

  test('enviados usa derivacion_enviados', async () => {
    const texto = await plan(
      `SELECT * FROM derivacion.derivacion d
        WHERE d.area_origen_id = (SELECT area_origen_id FROM derivacion.derivacion LIMIT 1)
          AND d.archivada_en IS NULL ORDER BY d.creada_en DESC, d.id DESC LIMIT 20`,
      [],
    );
    expect(texto).toContain('derivacion_enviados');
  });

  test('la vista de archivados usa los índices de archivadas', async () => {
    const texto = await plan(
      `SELECT expediente_id FROM derivacion.derivacion
        WHERE archivada_en IS NOT NULL
          AND area_destino_id = (SELECT area_destino_id FROM derivacion.derivacion LIMIT 1)`,
      [],
    );
    expect(texto).toContain('derivacion_archivadas_destino');
  });
});
