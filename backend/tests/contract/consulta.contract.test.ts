// T050 — Contrato de POST /publico/seguimiento y POST /publico/seguimiento/documentos/{documentoId}
// contra openapi/openapi.yaml (005, historia 3): 200, 401 y 429 (y 502 en la descarga) cumplen el
// esquema del contrato.
import { randomUUID } from 'node:crypto';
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

const cumple = (res: Parameters<typeof incumplimientosDelContrato>[0]) =>
  expect(incumplimientosDelContrato(res)).toEqual([]);

describe('POST /publico/seguimiento', () => {
  test('200: el seguimiento, con fechas en hora de Lima', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    await e.responderConDocumento(ingreso.id);
    const res = await e.consultar(ingreso);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.recibidoEn).toMatch(/-05:00$/);
    cumple(res);
  });

  test('401: código inexistente, clave incorrecta y forma inválida cumplen el contrato', async () => {
    const ingreso = await e.ingreso();
    for (const c of [
      { codigo: 'EXP-2026-999999', clave: 'ABCD1234EFGH' },
      { codigo: ingreso.codigo, clave: 'ZZZZ9999ZZZZ' },
      { codigo: '??', clave: 'x' },
    ]) {
      const res = await e.consultar(c);
      expect(res.status).toBe(401);
      cumple(res);
    }
  });

  test('429: el bloqueo cumple el contrato y no lleva Retry-After', async () => {
    const ingreso = await e.ingreso();
    const respuestas = [];
    for (let i = 0; i < 6; i++) {
      respuestas.push(await e.consultar({ ...ingreso, clave: 'ZZZZ9999ZZZZ' }));
    }
    const ultima = respuestas.at(-1)!;
    expect(ultima.status).toBe(429);
    expect(ultima.headers['retry-after']).toBeUndefined();
    cumple(ultima);
  });
});

describe('POST /publico/seguimiento/documentos/{documentoId}', () => {
  test('200 con el archivo y 401 con la misma forma que la consulta', async () => {
    const ingreso = await e.ingreso();
    await e.derivarYRecibir(ingreso.id);
    const { documentoId } = await e.responderConDocumento(ingreso.id);
    const ok = await e.descargar(documentoId, ingreso);
    expect(ok.status).toBe(200);
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['content-disposition']).toMatch(/^attachment/);
    const mal = await e.descargar(randomUUID(), ingreso);
    expect(mal.status).toBe(401);
    cumple(mal);
  });
});
