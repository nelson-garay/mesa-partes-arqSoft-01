// T047 — Origen y proxy (005, research D3; SC-005; H3-E6): con `trust proxy` = 1 un
// `X-Forwarded-For` falsificado con una cadena de dos entradas no cambia el origen contado (cuenta
// la última, la que escribe Caddy), y 21 fallos desde un origen sobre códigos distintos lo bloquean
// ANTES de 25 intentos.
import request from 'supertest';
import { CSRF } from '../soporte/aplicacion.js';
import { API_SEGUIMIENTO, iniciarEscenarioConsulta, type EscenarioConsulta } from './soporte.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const falla = (n: number, xff: string) =>
  request(e.sistema.app)
    .post(API_SEGUIMIENTO)
    .set(CSRF)
    .set('X-Forwarded-For', xff)
    .send({ codigo: `EXP-2026-5${String(n).padStart(5, '0')}`, clave: 'ABCD1234EFGH' });

test('la primera entrada de X-Forwarded-For (la del cliente) no cambia el origen contado', async () => {
  const proxy = '203.0.113.50';
  let bloqueos = 0;
  // Cada petición declara un «cliente» distinto en la primera entrada; el origen real es el proxy.
  for (let i = 0; i < 25; i++) {
    const res = await falla(i, `10.${i}.0.1, ${proxy}`);
    if (res.status === 429) bloqueos++;
  }
  expect(bloqueos).toBeGreaterThan(0);
});

test('21 fallos desde un origen sobre códigos distintos lo bloquean antes de 25 intentos', async () => {
  const origen = '203.0.113.60';
  const estados: number[] = [];
  for (let i = 0; i < 25; i++) estados.push((await falla(100 + i, origen)).status);
  const primerBloqueo = estados.indexOf(429) + 1;
  expect(primerBloqueo).toBeGreaterThan(0);
  expect(primerBloqueo).toBeLessThan(25);
  expect(estados.slice(0, 20).every((s) => s === 401)).toBe(true);
});

test('un origen bloqueado no impide consultar desde otro', async () => {
  const { codigo, clave } = await e.ingreso();
  for (let i = 0; i < 22; i++) await falla(200 + i, '203.0.113.70');
  expect((await e.consultar({ codigo, clave }, '203.0.113.71')).status).toBe(200);
});
