// T039 — Contrato de la derivación del ingreso contra openapi/openapi.yaml: preparación, derivar
// (201, 200 con la misma Idempotency-Key, 400, 403, 409, 428) y el documento de derivación.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import {
  administradoPresencial,
  crearArea,
  derivar,
  prepararDerivacion,
  registrarPresencial,
  sesionDe,
  subirAdjuntoDerivacion,
  subirAdjuntoPersonal,
  type SesionDePersonal,
} from '../integration/soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../integration/soporte/portal.js';
import { pdfValido } from '../fixtures/archivos/fabrica.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let destino: string;

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

async function ingreso(): Promise<string> {
  const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido(randomUUID()));
  const res = await registrarPresencial(operador, {
    ingreso: { tipoTramiteId: tipo.tipoId },
    administrado: administradoPresencial(),
    adjuntos: [adj.body.id],
  });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  sistema = await iniciarAplicacionDePruebas(base, { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS });
  tipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
  destino = await crearArea(base);
});
afterAll(async () => {
  await sistema?.cerrar();
  await base?.cerrar();
});

describe('GET /derivacion/expedientes/{expedienteId}/preparacion', () => {
  test('200, 401, 403 y 404', async () => {
    const id = await ingreso();
    const ok = await prepararDerivacion(operador, id);
    expect(ok.status).toBe(200);
    cumple(ok);
    const sin = await request(sistema.app).get(`/api/v1/derivacion/expedientes/${id}/preparacion`);
    expect(sin.status).toBe(401);
    cumple(sin);
    const admin = await sesionDe(base, sistema.app, 'ADMINISTRADOR_SISTEMA');
    const prohibido = await prepararDerivacion(admin, id);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
    const no = await prepararDerivacion(operador, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});

describe('POST /derivacion/expedientes/{expedienteId}/derivaciones', () => {
  test('201 y 200 con la misma Idempotency-Key', async () => {
    const id = await ingreso();
    const clave = randomUUID();
    const creada = await derivar(operador, id, { areaId: destino }, {}, clave);
    expect(creada.status).toBe(201);
    cumple(creada);
    const repetida = await derivar(operador, id, { areaId: destino }, {}, clave);
    expect(repetida.status).toBe(200);
    expect(repetida.body.operacionId).toBe(creada.body.operacionId);
    cumple(repetida);
  });

  test('400, 403, 409 y 428', async () => {
    const id = await ingreso();
    const mal = await derivar(operador, id, { areaId: destino, indicaciones: '   ' });
    expect(mal.status).toBe(400);
    cumple(mal);

    const usuarioDeArea = await sesionDe(base, sistema.app, 'USUARIO_AREA');
    const prohibido = await derivar(usuarioDeArea, id, { areaId: destino });
    expect(prohibido.status).toBe(403);
    expect(prohibido.body.codigo).toBe('SIN_PERMISO_DERIVAR');
    cumple(prohibido);

    const sinClave = await derivar(operador, id, { areaId: destino }, {}, null);
    expect(sinClave.status).toBe(428);
    cumple(sinClave);

    expect((await derivar(operador, id, { areaId: destino })).status).toBe(201);
    const otra = await derivar(operador, id, { areaId: destino });
    expect(otra.status).toBe(409);
    expect(otra.body.codigo).toBe('EXPEDIENTE_YA_DERIVADO');
    cumple(otra);
  });
});

describe('POST /derivacion/adjuntos', () => {
  test('201 AdjuntoTemporal y 422 de un archivo no permitido', async () => {
    const ok = await subirAdjuntoDerivacion(operador, await pdfValido('proveído'));
    expect(ok.status).toBe(201);
    cumple(ok);
    const mal = await subirAdjuntoDerivacion(operador, Buffer.from('texto'), 'nota.txt');
    expect(mal.status).toBe(422);
    cumple(mal);
  });
});
