// T039 — Contrato de la derivación del ingreso contra openapi/openapi.yaml: preparación, derivar
// (201, 200 con la misma Idempotency-Key, 400, 403, 409, 428) y el documento de derivación.
// T110 — Historia 3: derivar con desdeDerivacionId, enviados y recorrido (completo y parcial).
// T132 — Historia 4: la devolución (201, 200, 400, 403, 404, 409, 428).
// T089 — Historia 2: bandeja, derivación, recepción, detalle para el área y descargas.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { CSRF, iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import {
  administradoPresencial,
  API_DERIVACION,
  bandejaArea,
  confirmarRecepcion,
  conSesion,
  crearArea,
  derivar,
  derivarDesde,
  descargarDocumentoArea,
  devolver,
  descargarDocumentoDerivacion,
  enviadosArea,
  expedienteParaArea,
  prepararDerivacion,
  recorridoExpediente,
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

describe('Historia 3: derivar desde un área, enviados y recorrido', () => {
  let secretaria: SesionDePersonal;
  let direccion: SesionDePersonal;
  let areaDireccion: string;

  /** Un ingreso derivado a `destino` (atención) y con la recepción confirmada. */
  async function recibido() {
    const expedienteId = await ingreso();
    const res = await derivar(operador, expedienteId, { areaId: destino });
    expect(res.status).toBe(201);
    const derivacionId = res.body.derivaciones[0].id as string;
    expect((await confirmarRecepcion(secretaria, derivacionId)).status).toBe(200);
    return { expedienteId, derivacionId };
  }

  beforeAll(async () => {
    secretaria = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
    areaDireccion = await crearArea(base);
    direccion = await sesionDe(base, sistema.app, 'DIRECCION_GENERAL', areaDireccion);
  });

  test('POST con desdeDerivacionId: 201 con la cerrada, 200 repetida, 403, 409 y 400', async () => {
    const { expedienteId, derivacionId } = await recibido();
    const clave = randomUUID();
    const ok = await derivarDesde(
      secretaria,
      expedienteId,
      derivacionId,
      { areaId: areaDireccion },
      {},
      clave,
    );
    expect(ok.status).toBe(201);
    expect(ok.body.derivaciones[0]).toMatchObject({
      derivaDesdeId: derivacionId,
      estado: 'PENDIENTE_RECEPCION',
    });
    expect(ok.body.cerrada).toMatchObject({ id: derivacionId, estado: 'DERIVADA' });
    cumple(ok);
    const repetida = await derivarDesde(
      secretaria,
      expedienteId,
      derivacionId,
      { areaId: areaDireccion },
      {},
      clave,
    );
    expect(repetida.status).toBe(200);
    cumple(repetida);

    // Pendiente de recepción: 409 RECEPCION_NO_CONFIRMADA.
    const pendiente = await derivarDesde(direccion, expedienteId, ok.body.derivaciones[0].id, {
      areaId: destino,
    });
    expect(pendiente.status).toBe(409);
    expect(pendiente.body.codigo).toBe('RECEPCION_NO_CONFIRMADA');
    cumple(pendiente);
    // La que ya derivó: 409 con el estado actual.
    const yaDerivada = await derivarDesde(secretaria, expedienteId, derivacionId, {
      areaId: areaDireccion,
    });
    expect(yaDerivada.status).toBe(409);
    expect(yaDerivada.body).toMatchObject({
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      estadoActual: 'DERIVADA',
    });
    cumple(yaDerivada);
    // Quien no tiene la derivación: 403.
    const otraArea = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const prohibido = await derivarDesde(otraArea, expedienteId, derivacionId, {
      areaId: areaDireccion,
    });
    expect(prohibido.status).toBe(403);
    expect(prohibido.body.codigo).toBe('SIN_PERMISO_DERIVAR');
    cumple(prohibido);
    // desdeDerivacionId que no es un uuid: 400.
    const mal = await derivarDesde(secretaria, expedienteId, 'no-es-uuid', { areaId: destino });
    expect(mal.status).toBe(400);
    cumple(mal);
  });

  test('GET /derivacion/enviados: 200 (con y sin filtros), 400, 401 y 403', async () => {
    const { expedienteId, derivacionId } = await recibido();
    expect(
      (await derivarDesde(secretaria, expedienteId, derivacionId, { areaId: areaDireccion }))
        .status,
    ).toBe(201);
    const ok = await enviadosArea(secretaria);
    expect(ok.status).toBe(200);
    expect(ok.body.elementos.length).toBeGreaterThan(0);
    expect(ok.body.elementos[0]).not.toHaveProperty('administrado');
    cumple(ok);
    const filtrada = await enviadosArea(secretaria, {
      estado: 'PENDIENTE_RECEPCION',
      desde: '2020-01-01',
      hasta: '2999-01-01',
      codigo: 'EXP',
      pagina: 1,
      tamanoPagina: 50,
    });
    expect(filtrada.status).toBe(200);
    cumple(filtrada);
    const mal = await enviadosArea(secretaria, { estado: 'NO_EXISTE' });
    expect(mal.status).toBe(400);
    cumple(mal);
    const sin = await request(sistema.app).get('/api/v1/derivacion/enviados');
    expect(sin.status).toBe(401);
    cumple(sin);
    const admin = await sesionDe(base, sistema.app, 'ADMINISTRADOR_SISTEMA');
    const prohibido = await enviadosArea(admin);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });

  test('GET /derivacion/expedientes/{id}/recorrido: completo, parcial, 401, 403 y 404', async () => {
    const { expedienteId, derivacionId } = await recibido();
    expect(
      (await derivarDesde(secretaria, expedienteId, derivacionId, { areaId: areaDireccion }))
        .status,
    ).toBe(201);
    const completo = await recorridoExpediente(operador, expedienteId);
    expect(completo.status).toBe(200);
    expect(completo.body).toMatchObject({ completo: true });
    expect(completo.body.derivaciones).toHaveLength(2);
    cumple(completo);
    // Secretaría ya no tiene una vigente: solo ve su actuación.
    const parcial = await recorridoExpediente(secretaria, expedienteId);
    expect(parcial.status).toBe(200);
    expect(parcial.body.completo).toBe(false);
    expect(parcial.body.derivaciones).toHaveLength(2);
    cumple(parcial);
    const ajena = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const vacio = await recorridoExpediente(ajena, expedienteId);
    expect(vacio.status).toBe(200);
    expect(vacio.body).toMatchObject({ completo: false, derivaciones: [] });
    cumple(vacio);
    const sin = await request(sistema.app).get(
      `/api/v1/derivacion/expedientes/${expedienteId}/recorrido`,
    );
    expect(sin.status).toBe(401);
    cumple(sin);
    const admin = await sesionDe(base, sistema.app, 'ADMINISTRADOR_SISTEMA');
    const prohibido = await recorridoExpediente(admin, expedienteId);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
    const no = await recorridoExpediente(operador, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});

describe('Historia 4: devolver una derivación', () => {
  let secretaria: SesionDePersonal;

  /** Un ingreso derivado a `destino` (atención), con la recepción confirmada si se pide. */
  async function derivado(recibida: boolean) {
    const expedienteId = await ingreso();
    const res = await derivar(operador, expedienteId, { areaId: destino });
    expect(res.status).toBe(201);
    const derivacionId = res.body.derivaciones[0].id as string;
    if (recibida) expect((await confirmarRecepcion(secretaria, derivacionId)).status).toBe(200);
    return { expedienteId, derivacionId };
  }

  beforeAll(async () => {
    secretaria = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
  });

  test('POST /derivacion/derivaciones/{id}/devolucion: 201 con la cerrada y 200 con la misma Idempotency-Key', async () => {
    const { derivacionId } = await derivado(true);
    const clave = randomUUID();
    const creada = await devolver(secretaria, derivacionId, 'No corresponde.', clave);
    expect(creada.status).toBe(201);
    expect(creada.body.derivaciones).toHaveLength(1);
    expect(creada.body.derivaciones[0]).toMatchObject({
      esDevolucion: true,
      devuelveId: derivacionId,
      estado: 'PENDIENTE_RECEPCION',
    });
    expect(creada.body.cerrada).toMatchObject({ id: derivacionId, estado: 'DEVUELTA' });
    cumple(creada);
    const repetida = await devolver(secretaria, derivacionId, 'No corresponde.', clave);
    expect(repetida.status).toBe(200);
    expect(repetida.body.operacionId).toBe(creada.body.operacionId);
    cumple(repetida);
  });

  test('POST …/devolucion: 400, 401, 403, 404 y 428', async () => {
    const { derivacionId } = await derivado(false);
    const sinMotivo = await devolver(secretaria, derivacionId, '   ');
    expect(sinMotivo.status).toBe(400);
    cumple(sinMotivo);
    const noUuid = await devolver(secretaria, 'no-es-uuid');
    expect(noUuid.status).toBe(400);
    cumple(noUuid);

    const sinClave = await conSesion(
      secretaria,
      request(secretaria.app)
        .post(`${API_DERIVACION}/derivaciones/${derivacionId}/devolucion`)
        .set(CSRF),
    ).send({ motivo: 'x' });
    expect(sinClave.status).toBe(428);
    cumple(sinClave);

    const sin = await request(sistema.app)
      .post(`${API_DERIVACION}/derivaciones/${derivacionId}/devolucion`)
      .set(CSRF)
      .set('Idempotency-Key', randomUUID())
      .send({ motivo: 'x' });
    expect(sin.status).toBe(401);
    cumple(sin);

    const admin = await sesionDe(base, sistema.app, 'ADMINISTRADOR_SISTEMA');
    const rolProhibido = await devolver(admin, derivacionId);
    expect(rolProhibido.status).toBe(403);
    cumple(rolProhibido);
    const otraArea = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const ajena = await devolver(otraArea, derivacionId);
    expect(ajena.status).toBe(403);
    expect(ajena.body.codigo).toBe('NO_ES_AREA_DESTINO');
    cumple(ajena);

    const no = await devolver(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('POST …/devolucion: 409 DERIVACION_CAMBIO_ESTADO, MESA_PARTES_NO_DEVUELVE y AREA_INACTIVA', async () => {
    const { derivacionId } = await derivado(true);
    const devuelta = await devolver(secretaria, derivacionId);
    expect(devuelta.status).toBe(201);
    const otra = await devolver(secretaria, derivacionId);
    expect(otra.status).toBe(409);
    expect(otra.body).toMatchObject({
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      estadoActual: 'DEVUELTA',
    });
    cumple(otra);

    // La devolución llega a Mesa de Partes, que no devuelve.
    const mesa = await devolver(operador, devuelta.body.derivaciones[0].id as string);
    expect(mesa.status).toBe(409);
    expect(mesa.body.codigo).toBe('MESA_PARTES_NO_DEVUELVE');
    cumple(mesa);

    // El área de origen se desactiva: no se le devuelve.
    const { derivacionId: otraId } = await derivado(false);
    const [origen] = (
      await base.superusuario.query<{ area_origen_id: string }>(
        'SELECT area_origen_id FROM derivacion.derivacion WHERE id = $1',
        [otraId],
      )
    ).rows;
    await base.superusuario.query(
      `UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1`,
      [origen!.area_origen_id],
    );
    try {
      const inactiva = await devolver(secretaria, otraId);
      expect(inactiva.status).toBe(409);
      expect(inactiva.body.codigo).toBe('AREA_INACTIVA');
      cumple(inactiva);
    } finally {
      await base.superusuario.query(
        `UPDATE administracion.area SET estado = 'ACTIVA' WHERE id = $1`,
        [origen!.area_origen_id],
      );
    }
  });
});
