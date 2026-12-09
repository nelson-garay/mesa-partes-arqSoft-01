// T039 — Contrato de la derivación del ingreso contra openapi/openapi.yaml: preparación, derivar
// (201, 200 con la misma Idempotency-Key, 400, 403, 409, 428) y el documento de derivación.
// T089 — Historia 2: bandeja, derivación, recepción, detalle para el área y descargas.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import {
  administradoPresencial,
  bandejaArea,
  confirmarRecepcion,
  crearArea,
  derivar,
  descargarDocumentoArea,
  descargarDocumentoDerivacion,
  expedienteParaArea,
  prepararDerivacion,
  registrarPresencial,
  sesionDe,
  subirAdjuntoDerivacion,
  subirAdjuntoPersonal,
  verDerivacion,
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

// T089 — historia 2: bandeja, derivación, recepción, detalle para el área y descargas.
describe('Historia 2: bandeja del área y recepción', () => {
  let tipoConCosto: TipoDePrueba;
  let secretaria: SesionDePersonal;
  let otraArea: SesionDePersonal;

  /** Un ingreso con costo y voucher, derivado a `destino` con esa finalidad y un documento. */
  async function derivado(finalidad: 'ATENCION' | 'CONOCIMIENTO') {
    const adjuntos = [];
    for (const clase of ['DIGITALIZADO', 'VOUCHER'] as const) {
      adjuntos.push(
        (await subirAdjuntoPersonal(operador, clase, await pdfValido(randomUUID()))).body.id,
      );
    }
    const reg = await registrarPresencial(operador, {
      ingreso: { tipoTramiteId: tipoConCosto.tipoId },
      administrado: administradoPresencial(),
      adjuntos,
    });
    expect(reg.status).toBe(201);
    const documento = await subirAdjuntoDerivacion(operador, await pdfValido('proveído'));
    const res = await derivar(
      operador,
      reg.body.id,
      { areaId: destino, finalidad },
      { documentoTemporalId: documento.body.id },
    );
    expect(res.status).toBe(201);
    const docs = reg.body.documentos as Array<{ id: string; clase: string }>;
    return {
      expedienteId: reg.body.id as string,
      derivacionId: res.body.derivaciones[0].id as string,
      operacionId: res.body.operacionId as string,
      voucherId: docs.find((d) => d.clase === 'VOUCHER')!.id,
      digitalizadoId: docs.find((d) => d.clase === 'DIGITALIZADO')!.id,
    };
  }

  beforeAll(async () => {
    tipoConCosto = await crearTipoDePrueba(base, { costo: '15.50' });
    secretaria = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
    otraArea = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
  });

  test('GET /derivacion/bandeja: 200 (con y sin filtros), 400, 401 y 403', async () => {
    await derivado('ATENCION');
    const ok = await bandejaArea(secretaria);
    expect(ok.status).toBe(200);
    expect(ok.body.elementos.length).toBeGreaterThan(0);
    cumple(ok);
    const filtrada = await bandejaArea(secretaria, {
      vista: 'TODAS',
      estado: 'PENDIENTE_RECEPCION',
      finalidad: 'ATENCION',
      desde: '2020-01-01',
      codigo: 'EXP',
      pagina: 1,
      tamanoPagina: 50,
    });
    expect(filtrada.status).toBe(200);
    cumple(filtrada);
    const mal = await bandejaArea(secretaria, { tamanoPagina: 500 });
    expect(mal.status).toBe(400);
    cumple(mal);
    const sin = await request(sistema.app).get('/api/v1/derivacion/bandeja');
    expect(sin.status).toBe(401);
    cumple(sin);
    const admin = await sesionDe(base, sistema.app, 'ADMINISTRADOR_SISTEMA');
    const prohibido = await bandejaArea(admin);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });

  test('GET /derivacion/derivaciones/{id}: 200, 403 y 404', async () => {
    const { derivacionId } = await derivado('ATENCION');
    const ok = await verDerivacion(secretaria, derivacionId);
    expect(ok.status).toBe(200);
    cumple(ok);
    const ajena = await verDerivacion(otraArea, derivacionId);
    expect(ajena.status).toBe(403);
    cumple(ajena);
    const no = await verDerivacion(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('POST /derivacion/derivaciones/{id}/recepcion: 200, 403, 404 y 409 con estadoActual', async () => {
    const { derivacionId } = await derivado('ATENCION');
    const ajena = await confirmarRecepcion(otraArea, derivacionId);
    expect(ajena.status).toBe(403);
    cumple(ajena);
    const ok = await confirmarRecepcion(secretaria, derivacionId);
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('RECIBIDA');
    cumple(ok);
    const otra = await confirmarRecepcion(secretaria, derivacionId);
    expect(otra.status).toBe(409);
    expect(otra.body).toMatchObject({
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      estadoActual: 'RECIBIDA',
    });
    cumple(otra);
    const no = await confirmarRecepcion(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('GET /derivacion/expedientes/{id}: 200 con voucher (atención) y sin voucher (conocimiento), 403 y 404', async () => {
    const atencion = await derivado('ATENCION');
    const conVoucher = await expedienteParaArea(secretaria, atencion.expedienteId);
    expect(conVoucher.status).toBe(200);
    expect(conVoucher.body.documentos.map((d: { clase: string }) => d.clase)).toContain('VOUCHER');
    expect(conVoucher.body).toHaveProperty('sinVoucher');
    cumple(conVoucher);

    const conocimiento = await derivado('CONOCIMIENTO');
    const sinVoucher = await expedienteParaArea(secretaria, conocimiento.expedienteId);
    expect(sinVoucher.status).toBe(200);
    expect(sinVoucher.body.documentos.map((d: { clase: string }) => d.clase)).not.toContain(
      'VOUCHER',
    );
    expect(sinVoucher.body).not.toHaveProperty('sinVoucher');
    cumple(sinVoucher);

    const ajena = await expedienteParaArea(otraArea, atencion.expedienteId);
    expect(ajena.status).toBe(403);
    expect(ajena.body.codigo).toBe('SIN_DERIVACION_VIGENTE');
    cumple(ajena);
    const no = await expedienteParaArea(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('GET /derivacion/expedientes/{id}/documentos/{documentoId}: 200, 403 (incluido VOUCHER_SOLO_ATENCION) y 404', async () => {
    const atencion = await derivado('ATENCION');
    const ok = await descargarDocumentoArea(secretaria, atencion.expedienteId, atencion.voucherId);
    expect(ok.status).toBe(200);
    expect(ok.headers.digest).toMatch(/^sha-256=/);
    cumple(ok);

    const conocimiento = await derivado('CONOCIMIENTO');
    const voucher = await descargarDocumentoArea(
      secretaria,
      conocimiento.expedienteId,
      conocimiento.voucherId,
    );
    expect(voucher.status).toBe(403);
    expect(voucher.body.codigo).toBe('VOUCHER_SOLO_ATENCION');
    cumple(voucher);

    const ajena = await descargarDocumentoArea(otraArea, atencion.expedienteId, atencion.voucherId);
    expect(ajena.status).toBe(403);
    cumple(ajena);
    const no = await descargarDocumentoArea(secretaria, atencion.expedienteId, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('GET /derivacion/operaciones/{id}/documento: 200, 403 y 404', async () => {
    const { operacionId } = await derivado('ATENCION');
    const ok = await descargarDocumentoDerivacion(secretaria, operacionId);
    expect(ok.status).toBe(200);
    cumple(ok);
    const ajena = await descargarDocumentoDerivacion(otraArea, operacionId);
    expect(ajena.status).toBe(403);
    cumple(ajena);
    const no = await descargarDocumentoDerivacion(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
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
