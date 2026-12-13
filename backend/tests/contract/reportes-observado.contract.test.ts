// T052 — Contrato de `GET /reportes/expedientes` frente a 004 (ADR-028, FR-015): «observado» no es un
// estado, así que `estado=OBSERVADO` se rechaza con 400 y la respuesta cumple el contrato. No edita
// `reportes.contract.test.ts` (007). Escrita, sin correr.
import request from 'supertest';
import { CSRF } from '../integration/soporte/aplicacion.js';
import { conSesion } from '../integration/soporte/personal.js';
import {
  iniciarEscenarioConsulta,
  type EscenarioConsulta,
} from '../integration/consulta/soporte.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let e: EscenarioConsulta;
beforeAll(async () => {
  e = await iniciarEscenarioConsulta();
});
afterAll(async () => {
  await e?.cerrar();
});

const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric' }).format(
  new Date(),
);

test('estado=OBSERVADO: 400 que cumple el contrato', async () => {
  const res = await conSesion(
    e.operador,
    request(e.sistema.app)
      .get('/api/v1/reportes/expedientes')
      .set(CSRF)
      .query({ periodo: 'ANIO', valor: anio, estado: 'OBSERVADO' }),
  );
  expect(res.status).toBe(400);
  expect(incumplimientosDelContrato(res)).toEqual([]);
});

test('sin ese filtro el reporte sigue respondiendo 200 con los cuatro estados de siempre', async () => {
  const res = await conSesion(
    e.operador,
    request(e.sistema.app)
      .get('/api/v1/reportes/expedientes')
      .set(CSRF)
      .query({ periodo: 'ANIO', valor: anio }),
  );
  expect(res.status).toBe(200);
  expect(Object.keys(res.body.porEstado).sort()).toEqual([
    'ARCHIVADO',
    'EN_TRAMITE',
    'RECIBIDO',
    'RESPONDIDO',
  ]);
  expect(incumplimientosDelContrato(res)).toEqual([]);
});
