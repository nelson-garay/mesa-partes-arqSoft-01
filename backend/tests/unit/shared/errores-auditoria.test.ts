// T054 — AUDITORIA_NO_DISPONIBLE (007, ADR-022): si no se puede dejar el evento del informe, no se
// entrega nada y la respuesta es 503 con la forma de problema existente, sin filtrar el detalle interno.
import express from 'express';
import request from 'supertest';
import { AuditoriaNoDisponibleError } from '../../../src/shared/errores.js';
import { manejadorErrores } from '../../../src/shared/http/errores.middleware.js';

async function responder(error: Error) {
  const app = express();
  app.get('/', () => {
    throw error;
  });
  app.use(manejadorErrores());
  return request(app).get('/');
}

test('se mapea a 503 con código AUDITORIA_NO_DISPONIBLE y application/problem+json', async () => {
  const res = await responder(new AuditoriaNoDisponibleError());
  expect(res.status).toBe(503);
  expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  expect(res.body).toMatchObject({
    status: 503,
    codigo: 'AUDITORIA_NO_DISPONIBLE',
    type: 'urn:mesa-partes:problema:auditoria_no_disponible',
  });
  expect(typeof res.body.title).toBe('string');
  expect(res.body.detail.length).toBeGreaterThan(10);
});

test('no filtra el detalle interno ni la causa (la causa queda en el error, no en la respuesta)', async () => {
  const causa = new Error('connection refused 10.0.0.5:5432 password=secreto');
  const res = await responder(new AuditoriaNoDisponibleError({ cause: causa }));
  expect(res.status).toBe(503);
  const texto = JSON.stringify(res.body);
  expect(texto).not.toContain('10.0.0.5');
  expect(texto).not.toContain('secreto');
  expect(texto).not.toContain('connection refused');
});
