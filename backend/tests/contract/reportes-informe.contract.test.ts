// T068 — Contrato de `GET /reportes/expedientes/informe` contra openapi/openapi.yaml (007, ADR-022):
// 200 application/pdf con Cache-Control no-store y Content-Disposition attachment, 401, 403 y 503
// (problem+json con `AUDITORIA_NO_DISPONIBLE`). Archivo propio: no se edita `reportes.contract.test.ts`.
import request from 'supertest';
import { iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import {
  comoBuffer,
  conSesion,
  crearArea,
  sesionDe,
  type SesionDePersonal,
} from '../integration/soporte/personal.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

type Entorno = Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;

let base: BaseDePruebas;
let entorno: Entorno;
let operador: SesionDePersonal;
let secretaria: SesionDePersonal;

const MES = { periodo: 'MES', valor: '2041-04' };
const RUTA = '/api/v1/reportes/expedientes/informe';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  operador = await sesionDe(base, entorno.app);
  secretaria = await sesionDe(base, entorno.app, 'USUARIO_AREA', await crearArea(base));
});
afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const cumple = (res: Parameters<typeof incumplimientosDelContrato>[0]) =>
  expect(incumplimientosDelContrato(res)).toEqual([]);

const informe = (s: SesionDePersonal, consulta: Record<string, string> = MES) =>
  comoBuffer(conSesion(s, request(s.app).get(RUTA).query(consulta)));

test('200: PDF con no-store y attachment, y el contrato lo documenta', async () => {
  const res = await informe(operador);
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toMatch(/application\/pdf/);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.headers['content-disposition']).toBe('attachment; filename="reporte-expedientes.pdf"');
  cumple(res);
});

test('400: filtro inválido con la forma de problema', async () => {
  const res = await informe(operador, { periodo: 'MES', valor: '2041-13' });
  expect(res.status).toBe(400);
  expect(res.headers['content-type']).toMatch(/problem\+json/);
  cumple(res);
});

test('401: sin sesión', async () => {
  const res = await request(entorno.app).get(RUTA).query(MES);
  expect(res.status).toBe(401);
  cumple(res);
});

test('403: un rol que no es Operador', async () => {
  const res = await informe(secretaria);
  expect(res.status).toBe(403);
  expect(res.headers['content-type']).toMatch(/problem\+json/);
  cumple(res);
});

test('503: sin poder auditar, AUDITORIA_NO_DISPONIBLE con la forma de problema y sin PDF', async () => {
  await base.superusuario.query('REVOKE INSERT ON historial.evento FROM app_mesa_partes');
  try {
    const res = await informe(operador);
    expect(res.status).toBe(503);
    expect(res.body.codigo).toBe('AUDITORIA_NO_DISPONIBLE');
    expect(res.headers['content-type']).toMatch(/problem\+json/);
    cumple(res);
  } finally {
    await base.superusuario.query('GRANT INSERT ON historial.evento TO app_mesa_partes');
  }
});
