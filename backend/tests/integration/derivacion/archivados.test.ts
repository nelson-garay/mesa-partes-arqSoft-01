// T078 — Vista de archivados (005; FR-025, H4-E8): un área ve solo donde participó (origen o destino),
// Mesa de Partes ve todos; filtros por fecha y código; el nombre del administrado solo con acceso.
import { iniciarEscenarioConsulta, type EscenarioConsulta } from '../consulta/soporte.js';
import {
  archivadosArea,
  archivar,
  confirmarRecepcion,
  crearArea,
  derivarDesde,
  sesionDe,
} from '../soporte/personal.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const codigos = (res: { body: { items: Array<{ codigo: string }> } }) =>
  res.body.items.map((i) => i.codigo).sort();

test('un área ve donde participó; Mesa de Partes ve todos; otra área, ninguno', async () => {
  // E1: Secretaría (destino) lo archiva. E2: Mesa de Partes archiva un por derivar.
  const e1 = await e.ingreso();
  await e.derivarYRecibir(e1.id);
  expect((await archivar(e.secretaria, e1.id)).status).toBe(201);
  const e2 = await e.ingreso();
  expect((await archivar(e.operador, e2.id, 'Oficio informativo.')).status).toBe(201);

  const ajena = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', await crearArea(e.base));
  const mesa = await archivadosArea(e.operador);
  expect(mesa.status).toBe(200);
  expect(codigos(mesa)).toEqual(expect.arrayContaining([e1.codigo, e2.codigo]));

  const secretaria = await archivadosArea(e.secretaria);
  expect(codigos(secretaria)).toContain(e1.codigo);
  expect(codigos(secretaria)).not.toContain(e2.codigo);
  expect(codigos(await archivadosArea(ajena))).toEqual([]);

  const item = secretaria.body.items.find((i: { codigo: string }) => i.codigo === e1.codigo);
  expect(item).toMatchObject({
    expedienteId: e1.id,
    area: expect.any(String),
    archivadoPor: e.secretaria.nombreUsuario,
  });
  expect(item.archivadoEn).toMatch(/\d{4}-\d{2}-\d{2}T/);
  // Más reciente primero.
  const fechas = mesa.body.items.map((i: { archivadoEn: string }) => i.archivadoEn);
  expect(fechas).toEqual([...fechas].sort().reverse());
});

test('el área de origen que ya no tiene la derivación vigente lo ve, pero sin el nombre del administrado', async () => {
  const ing = await e.ingreso();
  const derivacionId = await e.derivarYRecibir(ing.id);
  const otra = await crearArea(e.base);
  const personalOtra = await sesionDe(e.base, e.sistema.app, 'USUARIO_AREA', otra);
  const der = await derivarDesde(e.secretaria, ing.id, derivacionId, { areaId: otra });
  await confirmarRecepcion(personalOtra, der.body.derivaciones[0].id);
  expect((await archivar(personalOtra, ing.id)).status).toBe(201);

  // El destino conserva el acceso: ve el nombre. El origen (Secretaría) participó pero ya no.
  const destino = (await archivadosArea(personalOtra, { codigo: ing.codigo })).body.items[0];
  expect(destino.administrado).toContain('Luis');
  const origen = (await archivadosArea(e.secretaria, { codigo: ing.codigo })).body.items[0];
  expect(origen.codigo).toBe(ing.codigo);
  expect(origen.administrado).toBeNull();
  // Mesa de Partes ve el nombre.
  const mesa = (await archivadosArea(e.operador, { codigo: ing.codigo })).body.items[0];
  expect(mesa.administrado).toContain('Luis');
});

test('filtra por código y por fecha de archivo (hora de Lima) y pagina', async () => {
  const ing = await e.ingreso();
  await e.derivarYRecibir(ing.id);
  await archivar(e.secretaria, ing.id);

  const porCodigo = await archivadosArea(e.operador, { codigo: ing.codigo.toLowerCase() });
  expect(codigos(porCodigo)).toEqual([ing.codigo]);

  const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
  expect(
    codigos(await archivadosArea(e.operador, { codigo: ing.codigo, desde: hoy, hasta: hoy })),
  ).toEqual([ing.codigo]);
  expect(
    codigos(await archivadosArea(e.operador, { codigo: ing.codigo, hasta: '2000-01-01' })),
  ).toEqual([]);
  expect(
    codigos(await archivadosArea(e.operador, { codigo: ing.codigo, desde: '2999-01-01' })),
  ).toEqual([]);

  const pagina = await archivadosArea(e.operador, { tamanoPagina: 1, pagina: 1 });
  expect(pagina.body.items).toHaveLength(1);
  expect(pagina.body.total).toBeGreaterThan(1);
});

test('rechaza filtros inválidos (400)', async () => {
  expect((await archivadosArea(e.operador, { desde: 'mañana' })).status).toBe(400);
  expect((await archivadosArea(e.operador, { tamanoPagina: 500 })).status).toBe(400);
});
