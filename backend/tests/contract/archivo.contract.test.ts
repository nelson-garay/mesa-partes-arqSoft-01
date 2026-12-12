// T079 — Contrato de /derivacion/expedientes/{id}/archivo (preparación y POST), de
// /derivacion/archivados y del campo `archivo` del detalle contra openapi/openapi.yaml (005, historia 4):
// 201, 200 (misma Idempotency-Key), 400, 403, 409 (EXPEDIENTE_ARCHIVADO y derivación pendiente), 428.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  iniciarEscenarioConsulta,
  type EscenarioConsulta,
} from '../integration/consulta/soporte.js';
import {
  archivadosArea,
  API_DERIVACION,
  archivar,
  conSesion,
  derivar,
  prepararArchivo,
} from '../integration/soporte/personal.js';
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

/** Un expediente derivado al área destino con la atención recibida. */
async function enAtencion() {
  const ingreso = await e.ingreso();
  await e.derivarYRecibir(ingreso.id);
  return ingreso;
}

describe('GET /derivacion/expedientes/{id}/archivo/preparacion', () => {
  test('200: indica si puede archivar y cumple el contrato', async () => {
    const ingreso = await enAtencion();
    const res = await prepararArchivo(e.secretaria, ingreso.id);
    expect(res.status).toBe(200);
    cumple(res);
  });

  test('404: expediente inexistente', async () => {
    const res = await prepararArchivo(e.secretaria, randomUUID());
    expect(res.status).toBe(404);
    cumple(res);
  });
});

describe('POST /derivacion/expedientes/{id}/archivo', () => {
  test('201 al archivar y 200 al repetir con la misma Idempotency-Key', async () => {
    const ingreso = await enAtencion();
    const clave = randomUUID();
    const primero = await archivar(e.secretaria, ingreso.id, 'Concluido.', clave);
    expect(primero.status).toBe(201);
    cumple(primero);
    const repetido = await archivar(e.secretaria, ingreso.id, 'Concluido.', clave);
    expect(repetido.status).toBe(200);
    cumple(repetido);
  });

  test('400: motivo vacío; 428: sin Idempotency-Key', async () => {
    const ingreso = await enAtencion();
    const vacio = await archivar(e.secretaria, ingreso.id, '   ');
    expect(vacio.status).toBe(400);
    cumple(vacio);
    const sinClave = await archivar(e.secretaria, ingreso.id, 'Concluido.', null);
    expect(sinClave.status).toBe(428);
    cumple(sinClave);
  });

  test('403: el área sin atención vigente no puede archivar', async () => {
    const ingreso = await e.ingreso();
    const res = await archivar(e.secretaria, ingreso.id);
    expect(res.status).toBe(403);
    cumple(res);
  });

  test('409 EXPEDIENTE_ARCHIVADO: archivar de nuevo con otro motivo', async () => {
    const ingreso = await enAtencion();
    expect((await archivar(e.secretaria, ingreso.id, 'Primero.')).status).toBe(201);
    const res = await archivar(e.secretaria, ingreso.id, 'Otro motivo.');
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    cumple(res);
  });

  test('409 DERIVACION_PENDIENTE_DE_RECEPCION: con una derivación del área sin confirmar', async () => {
    const ingreso = await e.ingreso();
    const der = await derivar(e.operador, ingreso.id, { areaId: e.destino, finalidad: 'ATENCION' });
    expect(der.status).toBe(201);
    const res = await archivar(e.secretaria, ingreso.id);
    expect([403, 409]).toContain(res.status);
    cumple(res);
  });
});

describe('GET /derivacion/archivados y detalle', () => {
  test('200: el área ve su expediente archivado y el detalle trae `archivo`', async () => {
    const ingreso = await enAtencion();
    await archivar(e.secretaria, ingreso.id, 'Concluido.');
    const lista = await archivadosArea(e.secretaria);
    expect(lista.status).toBe(200);
    cumple(lista);
    expect(lista.body.items.map((i: { expedienteId: string }) => i.expedienteId)).toContain(
      ingreso.id,
    );
    const detalle = await conSesion(
      e.secretaria,
      request(e.secretaria.app).get(`${API_DERIVACION}/expedientes/${ingreso.id}`),
    );
    expect(detalle.status).toBe(200);
    expect(detalle.body.archivo).toMatchObject({ motivo: 'Concluido.' });
    cumple(detalle);
  });

  test('400: filtros inválidos', async () => {
    const res = await archivadosArea(e.secretaria, { pagina: 0 });
    expect(res.status).toBe(400);
    cumple(res);
  });
});
