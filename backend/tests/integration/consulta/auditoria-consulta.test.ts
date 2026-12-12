// T048 — Auditoría y registros (005, research D7; FR-026, SC-008): la clave no aparece en ningún
// registro de `pino` ni en el historial; `origen` en los eventos es un HMAC y nunca una IP; una clave
// incorrecta registra SEGUIMIENTO_DENEGADO; hay UN solo SEGUIMIENTO_BLOQUEADO por bloqueo; y un código
// inexistente registra el evento sin id (con el código solo si cumple la forma).
import { iniciarEscenarioConsulta, type EscenarioConsulta } from './soporte.js';

const IP = '203.0.113.90';
let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

test('una consulta correcta registra SEGUIMIENTO_CONSULTADO con actor anónimo y origen HMAC', async () => {
  const { id, codigo, clave } = await e.ingreso();
  expect((await e.consultar({ codigo, clave }, IP)).status).toBe(200);
  const [ev] = (await e.eventos('SEGUIMIENTO_CONSULTADO')).filter((x) => x.entidad_id === id);
  expect(ev).toBeDefined();
  expect(ev.actor_tipo).toBe('ANONIMO');
  expect(ev.actor_nombre_usuario).toBe('administrado (sin cuenta)');
  expect(ev.detalle.origen).toMatch(/^[0-9a-f]{16}$/);
});

test('la clave incorrecta registra SEGUIMIENTO_DENEGADO con el expediente; el origen no es una IP', async () => {
  const { id, codigo } = await e.ingreso();
  await e.consultar({ codigo, clave: 'ZZZZ9999ZZZZ' }, IP);
  const ev = (await e.eventos('SEGUIMIENTO_DENEGADO')).find((x) => x.entidad_id === id);
  expect(ev).toBeDefined();
  expect(ev.detalle.origen).not.toContain(IP);
  expect(JSON.stringify(ev)).not.toContain(IP);
});

test('un código inexistente registra el evento sin id y con el código solo si cumple la forma', async () => {
  await e.consultar({ codigo: 'EXP-2026-313131', clave: 'ABCD1234EFGH' }, IP);
  await e.consultar({ codigo: "'; DROP TABLE x;--", clave: 'ABCD1234EFGH' }, IP);
  const eventos = (await e.eventos('SEGUIMIENTO_DENEGADO')).filter((x) => x.entidad_id === null);
  const etiquetas = eventos.map((x) => x.entidad_etiqueta);
  expect(etiquetas).toContain('EXP-2026-313131');
  expect(etiquetas).toContain('código con formato inválido');
  expect(JSON.stringify(eventos)).not.toContain('DROP TABLE');
});

test('un solo SEGUIMIENTO_BLOQUEADO por bloqueo: los demás bloqueados no escriben en el historial', async () => {
  const { id, codigo } = await e.ingreso();
  const antes = (await e.eventos('SEGUIMIENTO_BLOQUEADO')).length;
  for (let i = 0; i < 10; i++) await e.consultar({ codigo, clave: 'ZZZZ9999ZZZZ' });
  const bloqueos = (await e.eventos('SEGUIMIENTO_BLOQUEADO')).length - antes;
  expect(bloqueos).toBe(1);
  const denegados = (await e.eventos('SEGUIMIENTO_DENEGADO')).filter((x) => x.entidad_id === id);
  expect(denegados).toHaveLength(5);
});

test('la clave nunca aparece en el registro de aplicación ni en el historial', async () => {
  const { codigo, clave } = await e.ingreso();
  const mala = 'QQQQ8888RRRR';
  await e.consultar({ codigo, clave: mala }, IP);
  await e.consultar({ codigo, clave }, IP);
  const texto = e.sistema.registros.join('\n');
  for (const secreto of [mala, clave, clave.replaceAll('-', '')])
    expect(texto).not.toContain(secreto);
  const historial = JSON.stringify(
    (await e.base.superusuario.query('SELECT * FROM historial.evento')).rows,
  );
  for (const secreto of [mala, clave, clave.replaceAll('-', '')])
    expect(historial).not.toContain(secreto);
  expect(historial).not.toContain(IP);
});
