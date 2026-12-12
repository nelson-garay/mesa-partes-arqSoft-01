// T090 — Bandeja del área (H2-E1, FR-009, FR-010; research D7): solo su área, de la más antigua a
// la más reciente, vista por defecto, filtros, búsqueda por código, nombre solo en las vigentes y
// los índices de D7.
import { bandejaArea, confirmarRecepcion, crearArea } from '../soporte/personal.js';
import { iniciarEscenario, type Escenario } from './soporte.js';

let e: Escenario;
let area: string;

interface Item {
  id: string;
  expedienteCodigo: string;
  finalidad: string;
  estado: string;
  administrado: string | null;
  tipoTramite: string | null;
  areaOrigen: { nombre: string };
  esDevolucion: boolean;
}

beforeAll(async () => {
  e = await iniciarEscenario();
  area = await crearArea(e.base);
});
afterAll(async () => {
  await e?.cerrar();
});

test('cada área ve solo lo suyo, en orden y con su etiqueta; la vista por defecto es lo pendiente', async () => {
  const usuario = await e.personalDe(area);
  const otra = await e.personalDe(await crearArea(e.base));
  const [a, b, c] = [await e.ingreso(), await e.ingreso(), await e.ingreso()];
  const d1 = await e.derivarA(a, area, 'ATENCION');
  const d2 = await e.derivarA(b, area, 'ATENCION');
  const d3 = await e.derivarA(c, area, 'CONOCIMIENTO');

  const res = await bandejaArea(usuario);
  expect(res.status).toBe(200);
  const elementos = res.body.elementos as Item[];
  expect(elementos.map((i) => i.id)).toEqual([d1.derivacionId, d2.derivacionId, d3.derivacionId]);
  expect(res.body.total).toBe(3);
  expect(elementos[2]).toMatchObject({
    finalidad: 'CONOCIMIENTO',
    estado: 'PENDIENTE_RECEPCION',
    administrado: 'Luis Huamán Torres',
    tipoTramite: e.tipo.nombre,
    esDevolucion: false,
  });
  expect((await bandejaArea(otra)).body.total).toBe(0);

  // Una de conocimiento ya recibida sale de la vista por defecto; una de atención recibida sigue.
  expect((await confirmarRecepcion(usuario, d3.derivacionId)).status).toBe(200);
  expect((await confirmarRecepcion(usuario, d1.derivacionId)).status).toBe(200);
  const pendientes = (await bandejaArea(usuario)).body.elementos as Item[];
  expect(pendientes.map((i) => i.id)).toEqual([d1.derivacionId, d2.derivacionId]);
  const todas = (await bandejaArea(usuario, { vista: 'TODAS' })).body.elementos as Item[];
  expect(todas.map((i) => i.id)).toEqual([d1.derivacionId, d2.derivacionId, d3.derivacionId]);
});

test('filtros por estado, finalidad y fecha, búsqueda por código y paginación', async () => {
  const destino = await crearArea(e.base);
  const usuario = await e.personalDe(destino);
  const x = await e.ingreso();
  const y = await e.ingreso();
  const dx = await e.derivarA(x, destino, 'ATENCION');
  const dy = await e.derivarA(y, destino, 'CONOCIMIENTO');
  await confirmarRecepcion(usuario, dx.derivacionId);

  const ids = async (consulta: Record<string, string | number>) =>
    ((await bandejaArea(usuario, consulta)).body.elementos as Item[]).map((i) => i.id);

  expect(await ids({ vista: 'TODAS', estado: 'RECIBIDA' })).toEqual([dx.derivacionId]);
  expect(await ids({ vista: 'TODAS', finalidad: 'CONOCIMIENTO' })).toEqual([dy.derivacionId]);
  const [fila] = await e.filas('SELECT codigo FROM recepcion.expediente WHERE id = $1', [y]);
  expect(await ids({ vista: 'TODAS', codigo: (fila!.codigo as string).toLowerCase() })).toEqual([
    dy.derivacionId,
  ]);
  expect(await ids({ vista: 'TODAS', desde: '2999-01-01' })).toEqual([]);
  expect(await ids({ vista: 'TODAS', hasta: '2999-01-01' })).toHaveLength(2);
  const pagina2 = await bandejaArea(usuario, { vista: 'TODAS', pagina: 2, tamanoPagina: 1 });
  expect(pagina2.body).toMatchObject({ total: 2 });
  expect((pagina2.body.elementos as Item[]).map((i) => i.id)).toEqual([dy.derivacionId]);
});

test('una derivación cerrada se lista sin el nombre del administrado (FR-009, FR-026)', async () => {
  const destino = await crearArea(e.base);
  const usuario = await e.personalDe(destino);
  const id = await e.ingreso();
  const { derivacionId } = await e.derivarA(id, destino);
  // Se cierra por SQL, como lo hará la devolución (historia 4).
  await e.base.superusuario.query(
    `UPDATE derivacion.derivacion
        SET estado = 'DEVUELTA', cerrada_en = now(), cerrada_por = $2, cerrada_por_derivacion_id = id
      WHERE id = $1`,
    [derivacionId, usuario.usuarioId],
  );
  const [item] = (await bandejaArea(usuario, { vista: 'TODAS' })).body.elementos as Item[];
  expect(item).toMatchObject({ id: derivacionId, estado: 'DEVUELTA', administrado: null });
  expect(item!.tipoTramite).toBe(e.tipo.nombre);
  expect((await bandejaArea(usuario)).body.total).toBe(0);
});

test('las consultas de la bandeja usan los índices de D7', async () => {
  const plan = async (sql: string) => {
    const cliente = await e.base.superusuario.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('SET LOCAL enable_seqscan = off');
      const { rows } = await cliente.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${sql}`);
      await cliente.query('ROLLBACK');
      return rows.map((r) => r['QUERY PLAN']).join('\n');
    } finally {
      cliente.release();
    }
  };
  // Desde la migración 012 (005) el índice parcial lleva `archivada_en IS NULL` en su predicado, igual
  // que la bandeja real: el plan solo puede usarlo si la consulta también trae ese filtro.
  expect(
    await plan(`SELECT * FROM derivacion.derivacion
                 WHERE area_destino_id = '${area}'
                   AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')
                   AND archivada_en IS NULL
                 ORDER BY creada_en, id`),
  ).toMatch(/derivacion_bandeja_vigente/);
  // Sin ese filtro, Postgres no puede probar el predicado del índice parcial y no lo usa: por eso la
  // consulta de arriba lo incluye (si esta aserción falla, el índice dejó de ser parcial).
  expect(
    await plan(`SELECT * FROM derivacion.derivacion
                 WHERE area_destino_id = '${area}'
                   AND estado IN ('PENDIENTE_RECEPCION', 'RECIBIDA')
                 ORDER BY creada_en, id`),
  ).not.toMatch(/derivacion_bandeja_vigente/);
  expect(
    await plan(`SELECT * FROM derivacion.derivacion
                 WHERE area_destino_id = '${area}' AND estado = 'RECIBIDA' AND finalidad = 'ATENCION'
                 ORDER BY creada_en, id`),
  ).toMatch(/derivacion_bandeja/);
});
