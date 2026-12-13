// T031 — Contrato de /observaciones/* contra openapi/openapi.yaml (004, historia 1): preparación,
// registrar (201, 200 con la misma Idempotency-Key, 400, 403, 404, 409, 428) y listar (200, 403,
// 404). Las denegaciones registran ACCESO_DENEGADO con su motivo. Escrita, sin correr.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import { iniciarAplicacionDePruebas } from '../integration/soporte/aplicacion.js';
import { crearTipoDePrueba, type TipoDePrueba } from '../integration/soporte/catalogo.js';
import {
  administradoPresencial,
  archivar,
  confirmarRecepcion,
  crearArea,
  derivar,
  registrarPresencial,
  sesionDe,
  subirAdjuntoPersonal,
  type SesionDePersonal,
} from '../integration/soporte/personal.js';
import { AVISO_RUTA_PRUEBAS } from '../integration/soporte/portal.js';
import {
  API_OBSERVACIONES,
  listarObservaciones,
  observar,
  prepararObservacion,
} from '../integration/observaciones/soporte.js';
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

describe('GET /observaciones/expedientes/{expedienteId}/preparacion', () => {
  test('200 si puede; 200 con el motivo si solo es conocimiento; 401, 403 y 404', async () => {
    const ok = await prepararObservacion(secretaria, await ingreso());
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ puedeObservar: true });
    cumple(ok);

    const conocimiento = await prepararObservacion(secretaria, await ingreso('CONOCIMIENTO'));
    expect(conocimiento.status).toBe(200);
    expect(conocimiento.body).toMatchObject({
      puedeObservar: false,
      motivo: 'SOLO_CONOCIMIENTO',
    });
    cumple(conocimiento);

    const sin = await request(sistema.app).get(
      `${API_OBSERVACIONES}/expedientes/${randomUUID()}/preparacion`,
    );
    expect(sin.status).toBe(401);
    cumple(sin);

    const prohibido = await prepararObservacion(operador, await ingreso());
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const no = await prepararObservacion(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});

describe('POST /observaciones/expedientes/{expedienteId}/observaciones', () => {
  test('201 y 200 con la misma Idempotency-Key', async () => {
    const id = await ingreso();
    const clave = randomUUID();
    const creada = await observar(secretaria, id, {}, clave);
    expect(creada.status).toBe(201);
    cumple(creada);
    const repetida = await observar(secretaria, id, {}, clave);
    expect(repetida.status).toBe(200);
    expect(repetida.body.id).toBe(creada.body.id);
    cumple(repetida);
  });

  test('400 con motivo vacío, de solo espacios, muy largo o con campos de más; 428 sin la clave', async () => {
    const id = await ingreso();
    for (const motivo of ['', '   ', 'x'.repeat(2001)]) {
      const mal = await observar(secretaria, id, { motivo });
      expect(mal.status).toBe(400);
      cumple(mal);
    }
    const extra = await observar(secretaria, id, { ...({ otro: 1 } as object) });
    expect(extra.status).toBe(400);
    cumple(extra);
    const sinClave = await observar(secretaria, id, {}, null);
    expect(sinClave.status).toBe(428);
    cumple(sinClave);
  });

  test('403: solo conocimiento, sin derivación y rol sin permiso; registra ACCESO_DENEGADO', async () => {
    const conocimiento = await ingreso('CONOCIMIENTO');
    const a = await observar(secretaria, conocimiento);
    expect(a.status).toBe(403);
    expect(a.body.codigo).toBe('SOLO_CONOCIMIENTO');
    cumple(a);
    expect((await eventos('ACCESO_DENEGADO', conocimiento)).length).toBeGreaterThanOrEqual(1);

    const ajena = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const b = await observar(ajena, await ingreso());
    expect(b.status).toBe(403);
    cumple(b);

    const c = await observar(operador, await ingreso());
    expect(c.status).toBe(403);
    cumple(c);
  });

  test('404 si el expediente no existe', async () => {
    const res = await observar(secretaria, randomUUID());
    expect(res.status).toBe(404);
    cumple(res);
  });

  test('409 OBSERVACION_YA_VIGENTE y 409 EXPEDIENTE_ARCHIVADO', async () => {
    const id = await ingreso();
    expect((await observar(secretaria, id)).status).toBe(201);
    const segunda = await observar(secretaria, id);
    expect(segunda.status).toBe(409);
    expect(segunda.body.codigo).toBe('OBSERVACION_YA_VIGENTE');
    cumple(segunda);

    const archivado = await ingreso();
    expect((await archivar(secretaria, archivado)).status).toBe(201);
    const res = await observar(secretaria, archivado);
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('EXPEDIENTE_ARCHIVADO');
    cumple(res);
  });
});

describe('GET /observaciones/expedientes/{expedienteId}/observaciones', () => {
  test('200 con la observación vigente; 403 sin derivación; 404', async () => {
    const id = await ingreso();
    await observar(secretaria, id, { motivo: 'Falta la copia del DNI.' });
    const lista = await listarObservaciones(secretaria, id);
    expect(lista.status).toBe(200);
    expect(lista.body.observaciones).toHaveLength(1);
    expect(lista.body.observaciones[0]).toMatchObject({
      numero: 1,
      vigente: true,
      subsanacion: null,
    });
    cumple(lista);

    const ajena = await sesionDe(base, sistema.app, 'USUARIO_AREA', await crearArea(base));
    const denegada = await listarObservaciones(ajena, id);
    expect(denegada.status).toBe(403);
    cumple(denegada);
    expect((await eventos('ACCESO_DENEGADO', id)).length).toBeGreaterThanOrEqual(1);

    const no = await listarObservaciones(secretaria, randomUUID());
    expect(no.status).toBe(404);
    cumple(no);
  });
});
