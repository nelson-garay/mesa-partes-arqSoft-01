// T053 — Contrato de `POST /publico/seguimiento/subsanacion` contra openapi/openapi.yaml (004, historia 2):
// 201, 200 con la misma Idempotency-Key, 400 (orden de campos), 401 y 429 con la misma forma que la
// consulta, 409, 413, 422 y 428 cumplen el esquema del contrato. Escrita, sin correr.
import type { Response } from 'supertest';
import { randomUUID } from 'node:crypto';
import { ejecutableRenombrado, pdfDeTamano } from '../fixtures/archivos/fabrica.js';
import {
  iniciarEscenarioSubsanacion,
  pdfNombrado,
  subsanar,
  type EscenarioSubsanacion,
} from '../integration/observaciones/soporte-subsanar.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let e: EscenarioSubsanacion;
beforeAll(async () => {
  e = await iniciarEscenarioSubsanacion();
});
afterAll(async () => {
  await e?.cerrar();
});

const cumple = (res: Parameters<typeof incumplimientosDelContrato>[0]) =>
  expect(incumplimientosDelContrato(res)).toEqual([]);

describe('POST /publico/seguimiento/subsanacion', () => {
  test('201 y, repetida con la misma Idempotency-Key, 200 con el mismo cuerpo', async () => {
    const ing = await e.expedienteObservado();
    const clave = randomUUID();
    const archivo = await pdfNombrado('dni.pdf');
    const a = await e.enviar(ing, { archivos: [archivo], idempotencia: clave });
    expect(a.status).toBe(201);
    expect(a.headers['cache-control']).toBe('no-store');
    cumple(a);
    const b = await e.enviar(ing, { archivos: [archivo], idempotencia: clave });
    expect(b.status).toBe(200);
    expect(b.body).toEqual(a.body);
    cumple(b);
  });

  test('401: código inexistente y clave incorrecta, con el cuerpo de la consulta', async () => {
    const ing = await e.expedienteObservado();
    for (const c of [
      { codigo: 'EXP-2026-999999', clave: 'ABCD1234EFGH' },
      { codigo: ing.codigo, clave: 'ZZZZ9999ZZZZ' },
    ]) {
      const res = await e.enviar(c, { archivos: [await pdfNombrado('dni.pdf')] });
      expect(res.status).toBe(401);
      expect(res.body.codigo).toBe('CONSULTA_NO_AUTORIZADA');
      cumple(res);
    }
  });

  test('429: el bloqueo es el mismo de la consulta y no lleva Retry-After', async () => {
    const ing = await e.expedienteObservado();
    let ultima: Response | undefined;
    for (let i = 0; i < 6; i++) {
      ultima = await e.enviar(
        { codigo: ing.codigo, clave: 'ZZZZ9999ZZZZ' },
        { archivos: [await pdfNombrado('dni.pdf')] },
      );
    }
    expect(ultima!.status).toBe(429);
    expect(ultima!.body.codigo).toBe('CONSULTA_BLOQUEADA');
    expect(ultima!.headers['retry-after']).toBeUndefined();
    cumple(ultima!);
  });

  test('400 ORDEN_DE_CAMPOS_INVALIDO: un archivo antes de codigo y clave', async () => {
    const ing = await e.expedienteObservado();
    const res = await subsanar(e.sistema.app, {
      codigo: ing.codigo,
      clave: ing.clave,
      archivos: [await pdfNombrado('dni.pdf')],
      orden: 'archivos-primero',
    });
    expect(res.status).toBe(400);
    expect(res.body.codigo).toBe('ORDEN_DE_CAMPOS_INVALIDO');
    cumple(res);
  });

  test('409: el expediente no tiene una observación vigente', async () => {
    const ing = await e.expedienteEnAtencion();
    const res = await e.enviar(ing, { archivos: [await pdfNombrado('dni.pdf')] });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('SIN_OBSERVACION_VIGENTE');
    cumple(res);
  });

  test('413: un archivo de más de 10 MB', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, {
      archivos: [{ nombre: 'grande.pdf', contenido: await pdfDeTamano(11) }],
    });
    expect(res.status).toBe(413);
    cumple(res);
  });

  test('422: un ejecutable renombrado como PDF', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, {
      archivos: [{ nombre: 'dni.pdf', contenido: ejecutableRenombrado() }],
    });
    expect(res.status).toBe(422);
    cumple(res);
  });

  test('428: sin Idempotency-Key', async () => {
    const ing = await e.expedienteObservado();
    const res = await e.enviar(ing, {
      archivos: [await pdfNombrado('dni.pdf')],
      idempotencia: null,
    });
    expect(res.status).toBe(428);
    cumple(res);
  });
});
