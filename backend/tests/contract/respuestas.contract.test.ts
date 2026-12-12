// T018 — Contrato de /respuestas/* contra openapi/openapi.yaml (005, historia 1): preparación,
// adjuntos, registrar (201, 200 con la misma Idempotency-Key, 400, 403, 404, 409, 428), listar y la
// descarga de un documento de respuesta. Las denegaciones por área o expediente registran
// ACCESO_DENEGADO con su motivo.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import {
  administradoPresencial,
  API_RESPUESTAS,
  confirmarRecepcion,
  crearArea,
  derivar,
  descargarDocumentoRespuesta,
  listarRespuestas,
  prepararRespuesta,
  registrarPresencial,
  responder,
  sesionDe,
  subirAdjuntoPersonal,
  subirAdjuntoRespuesta,
  type SesionDePersonal,
} from '../integration/soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../integration/soporte/portal.js';
import { pdfValido } from '../fixtures/archivos/fabrica.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let sistema: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let tipo: TipoDePrueba;
let operador: SesionDePersonal;
let secretaria: SesionDePersonal;
let destino: string;

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

/** Un ingreso derivado a `destino`; con `recibir`, la atención ya está recibida. */
async function ingreso(finalidad: 'ATENCION' | 'CONOCIMIENTO' = 'ATENCION', recibir = true) {
  const adj = await subirAdjuntoPersonal(operador, 'DIGITALIZADO', await pdfValido(randomUUID()));
  const reg = await registrarPresencial(operador, {
    ingreso: { tipoTramiteId: tipo.tipoId },
    administrado: administradoPresencial(),
    adjuntos: [adj.body.id],
  });
  expect(reg.status).toBe(201);
  const der = await derivar(operador, reg.body.id, { areaId: destino, finalidad });
  expect(der.status).toBe(201);
  if (recibir) await confirmarRecepcion(secretaria, der.body.derivaciones[0].id);
  return reg.body.id as string;
}

const eventos = async (accion: string, expedienteId: string) =>
  (
    await base.superusuario.query(
      'SELECT detalle FROM historial.evento WHERE accion = $1 AND entidad_id = $2',
      [accion, expedienteId],
    )
  ).rows;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  sistema = await iniciarAplicacionDePruebas(base, { AVISO_DATOS_RUTA: AVISO_RUTA_PRUEBAS });
  tipo = await crearTipoDePrueba(base, { costo: '0' });
  operador = await sesionDe(base, sistema.app);
  destino = await crearArea(base);
  secretaria = await sesionDe(base, sistema.app, 'USUARIO_AREA', destino);
});
afterAll(async () => {
  await sistema?.cerrar();
  await base?.cerrar();
});

describe('GET /respuestas/expedientes/{expedienteId}/preparacion', () => {
  test('200 si puede; 200 con el motivo si solo es conocimiento; 401, 403 y 404', async () => {
    const ok = await prepararRespuesta(secretaria, await ingreso());
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ puedeResponder: true, tieneCorreo: false });
    cumple(ok);

    const conocimiento = await prepararRespuesta(secretaria, await ingreso('CONOCIMIENTO'));
    expect(conocimiento.body).toEqual({
      puedeResponder: false,
      motivoNoPuede: 'SOLO_CONOCIMIENTO',
    });
    cumple(conocimiento);

    const sin = await request(sistema.app).get(
      `${API_RESPUESTAS}/expedientes/${randomUUID()}/preparacion`,
    );
    expect(sin.status).toBe(401);
    cumple(sin);

    const prohibido = await prepararRespuesta(operador, await ingreso());
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const no = await prepararRespuesta(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});

describe('POST /respuestas/adjuntos', () => {
  test('201, 403 y 422', async () => {
    const ok = await subirAdjuntoRespuesta(secretaria, await pdfValido('respuesta'));
    expect(ok.status).toBe(201);
    cumple(ok);
    const prohibido = await subirAdjuntoRespuesta(operador, await pdfValido('respuesta'));
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
    const malo = await subirAdjuntoRespuesta(secretaria, Buffer.from('no es un pdf'));
    expect(malo.status).toBe(422);
    cumple(malo);
  });
});

describe('POST /respuestas/expedientes/{expedienteId}/respuestas', () => {
  test('201 y 200 con la misma Idempotency-Key', async () => {
    const id = await ingreso();
    const clave = randomUUID();
    const adj = await subirAdjuntoRespuesta(secretaria, await pdfValido(randomUUID()));
    const creada = await responder(secretaria, id, { adjuntos: [adj.body.id] }, clave);
    expect(creada.status).toBe(201);
    cumple(creada);
    const repetida = await responder(secretaria, id, { adjuntos: [adj.body.id] }, clave);
    expect(repetida.status).toBe(200);
    expect(repetida.body.id).toBe(creada.body.id);
    cumple(repetida);
  });

  test('400 sin texto o con campos de más, y 428 sin Idempotency-Key', async () => {
    const id = await ingreso();
    const mal = await responder(secretaria, id, { texto: '   ' });
    expect(mal.status).toBe(400);
    cumple(mal);
    const extra = await responder(secretaria, id, { texto: 'x', ...({ otro: 1 } as object) });
    expect(extra.status).toBe(400);
    cumple(extra);
    const sinClave = await responder(secretaria, id, {}, null);
    expect(sinClave.status).toBe(428);
    cumple(sinClave);
  });

  test('403: solo conocimiento, sin derivación y rol sin permiso; registra ACCESO_DENEGADO', async () => {
    const conocimiento = await ingreso('CONOCIMIENTO');
    const a = await responder(secretaria, conocimiento);
    expect(a.status).toBe(403);
    expect(a.body.codigo).toBe('SOLO_CONOCIMIENTO');
    cumple(a);
    expect(await eventos('ACCESO_DENEGADO', conocimiento)).toEqual(
      expect.arrayContaining([
        { detalle: expect.objectContaining({ motivo: 'SOLO_CONOCIMIENTO' }) },
      ]),
    );

    const otra = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const propio = await ingreso();
    const b = await responder(otra, propio);
    expect(b.status).toBe(403);
    expect(b.body.codigo).toBe('SIN_ATENCION_VIGENTE');
    cumple(b);
    expect(await eventos('ACCESO_DENEGADO', propio)).toEqual(
      expect.arrayContaining([
        { detalle: expect.objectContaining({ motivo: 'SIN_ATENCION_VIGENTE' }) },
      ]),
    );

    const c = await responder(operador, propio);
    expect(c.status).toBe(403);
    cumple(c);
  });

  test('404 si el expediente no existe y 409 al corregir una respuesta de otro expediente', async () => {
    const no = await responder(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);

    const a = await ingreso();
    const b = await ingreso();
    const original = await responder(secretaria, a);
    const ajena = await responder(secretaria, b, { corrigeId: original.body.id });
    expect(ajena.status).toBe(409);
    expect(ajena.body.codigo).toBe('CORRECCION_INVALIDA');
    cumple(ajena);
  });
});

describe('GET /respuestas/expedientes/{expedienteId}/respuestas y su documento', () => {
  test('200 con las respuestas, 403 a otra área y 404', async () => {
    const id = await ingreso();
    await responder(secretaria, id, { texto: 'Primera.' });
    await responder(secretaria, id, { texto: 'Segunda.' });
    const ok = await listarRespuestas(secretaria, id);
    expect(ok.status).toBe(200);
    expect(ok.body.map((r: { texto: string }) => r.texto)).toEqual(['Segunda.', 'Primera.']);
    expect(ok.body[0].responsable).toBe(secretaria.nombreUsuario);
    cumple(ok);

    const otra = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const prohibido = await listarRespuestas(otra, id);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
    expect(await eventos('ACCESO_DENEGADO', id)).toHaveLength(1);

    const no = await listarRespuestas(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });

  test('descarga el documento (200, 403 a otra área, 404)', async () => {
    const id = await ingreso();
    const contenido = await pdfValido('para descargar');
    const adj = await subirAdjuntoRespuesta(secretaria, contenido, 'oficio.pdf');
    const res = await responder(secretaria, id, { adjuntos: [adj.body.id] });
    const documentoId = res.body.documentos[0].id as string;

    const ok = await descargarDocumentoRespuesta(secretaria, id, res.body.id, documentoId);
    expect(ok.status).toBe(200);
    expect(Buffer.compare(ok.body as Buffer, contenido)).toBe(0);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');

    const otra = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const prohibido = await descargarDocumentoRespuesta(otra, id, res.body.id, documentoId);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const no = await descargarDocumentoRespuesta(secretaria, id, res.body.id, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});
