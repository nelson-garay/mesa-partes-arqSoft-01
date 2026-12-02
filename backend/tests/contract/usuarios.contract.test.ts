// T088 — Contrato de /usuarios, /usuarios/{id}, /usuarios/{id}/asignacion,
// /usuarios/{id}/asignaciones, /usuarios/{id}/estado y /usuarios/{id}/contrasena (y del listado
// de /areas que usa el formulario), contra openapi/openapi.yaml (copia de contracts/openapi.yaml).
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../integration/soporte/aplicacion.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let admin: string;
let adminId: string;
let operador: string;
let area: string;
let areaCerrada: string;
const CLAVE = 'una frase larga para el contrato';
const INICIAL = 'frase inicial asignada en el contrato';
const INEXISTENTE = '0193a5c2-0000-7000-8000-0000000fffff';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  adminId = await crearUsuarioDePrueba(base, {
    nombreUsuario: 'contrato.admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  await crearUsuarioDePrueba(base, { nombreUsuario: 'contrato.operador', contrasena: CLAVE });
  admin = cookieDe(await iniciarSesion(entorno.app, 'contrato.admin', CLAVE));
  operador = cookieDe(await iniciarSesion(entorno.app, 'contrato.operador', CLAVE));
  const activa = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  const cerrada = await base.superusuario.query<{ id: string }>(
    `INSERT INTO administracion.area (nombre, estado) VALUES ('Área Cerrada', 'DESACTIVADA')
     RETURNING id`,
  );
  area = activa.rows[0]!.id;
  areaCerrada = cerrada.rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const api = () => request(entorno.app);
const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

function crear(nombreUsuario: string, cambios: Record<string, unknown> = {}, cookie = admin) {
  return api()
    .post('/api/v1/usuarios')
    .set(CSRF)
    .set('Cookie', cookie)
    .send({
      nombreUsuario,
      nombreCompleto: 'Persona del Contrato',
      rol: 'USUARIO_AREA',
      areaId: area,
      contrasenaInicial: INICIAL,
      ...cambios,
    });
}

function modificar(
  metodo: 'patch' | 'put',
  ruta: string,
  cuerpo: object,
  version: number | null,
  cookie = admin,
) {
  const peticion = api()[metodo](`/api/v1${ruta}`).set(CSRF).set('Cookie', cookie);
  if (version !== null) peticion.set('If-Match', `"${version}"`);
  return peticion.send(cuerpo);
}

async function nuevo(nombreUsuario: string) {
  const res = await crear(nombreUsuario);
  expect(res.status).toBe(201);
  return res.body as { id: string; version: number };
}

describe('GET /usuarios', () => {
  test('200 con una página de Usuario', async () => {
    await nuevo('contrato.listado');
    const res = await api().get('/api/v1/usuarios').query({ tamanoPagina: 5 }).set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body.elementos.length).toBeGreaterThan(0);
    cumple(res);
  });

  test('401 sin sesión y 403 para otro rol', async () => {
    const sinSesion = await api().get('/api/v1/usuarios');
    expect(sinSesion.status).toBe(401);
    cumple(sinSesion);
    const otroRol = await api().get('/api/v1/usuarios').set('Cookie', operador);
    expect(otroRol.status).toBe(403);
    cumple(otroRol);
  });
});

describe('POST /usuarios', () => {
  test('201 con Usuario, ETag y Location', async () => {
    const res = await crear('contrato.creado');
    expect(res.status).toBe(201);
    expect(res.headers.etag).toBe('"1"');
    expect(res.headers.location).toBe(`/api/v1/usuarios/${res.body.id}`);
    cumple(res);
  });

  test('400, 403, 409 y 422 con Problema', async () => {
    const invalido = await crear('no válido');
    expect(invalido.status).toBe(400);
    cumple(invalido);

    const prohibido = await crear('contrato.prohibido', {}, operador);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const repetido = await crear('CONTRATO.CREADO');
    expect(repetido.status).toBe(409);
    cumple(repetido);

    const areaDesactivada = await crear('contrato.cerrada', { areaId: areaCerrada });
    expect(areaDesactivada.status).toBe(409);
    cumple(areaDesactivada);

    const corta = await crear('contrato.corta', { contrasenaInicial: 'corta' });
    expect(corta.status).toBe(422);
    expect(corta.body.motivos).toContain('MUY_CORTA');
    cumple(corta);
  });
});

describe('GET y PATCH /usuarios/{id}', () => {
  test('GET: 200 con Usuario y ETag; 403; 404', async () => {
    const res = await api().get(`/api/v1/usuarios/${adminId}`).set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.headers.etag).toMatch(/^"\d+"$/);
    cumple(res);

    const prohibido = await api().get(`/api/v1/usuarios/${adminId}`).set('Cookie', operador);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const noExiste = await api().get(`/api/v1/usuarios/${INEXISTENTE}`).set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });

  test('PATCH: 200, 412, 428 y 404', async () => {
    const u = await nuevo('contrato.editado');
    const ok = await modificar('patch', `/usuarios/${u.id}`, { nombreCompleto: 'Nombre Nuevo' }, 1);
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('"2"');
    cumple(ok);

    const viejo = await modificar('patch', `/usuarios/${u.id}`, { nombreCompleto: 'Otro' }, 1);
    expect(viejo.status).toBe(412);
    expect(viejo.body.codigo).toBe('REGISTRO_MODIFICADO');
    cumple(viejo);

    const sinVersion = await modificar(
      'patch',
      `/usuarios/${u.id}`,
      { nombreCompleto: 'Otro' },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);

    const noExiste = await modificar(
      'patch',
      `/usuarios/${INEXISTENTE}`,
      { nombreCompleto: 'Otro' },
      1,
    );
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('PUT /usuarios/{id}/asignacion', () => {
  test('200, 409, 412 y 428', async () => {
    const u = await nuevo('contrato.asignado');
    const ok = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'DIRECCION_GENERAL', areaId: area },
      1,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.rol).toBe('DIRECCION_GENERAL');
    cumple(ok);

    const cerrada = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'DIRECCION_GENERAL', areaId: areaCerrada },
      2,
    );
    expect(cerrada.status).toBe(409);
    cumple(cerrada);

    const viejo = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'USUARIO_AREA', areaId: area },
      1,
    );
    expect(viejo.status).toBe(412);
    cumple(viejo);

    const sinVersion = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'USUARIO_AREA', areaId: area },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);
  });
});

describe('GET /usuarios/{id}/asignaciones', () => {
  test('200 con Asignacion[] y 404', async () => {
    const u = await nuevo('contrato.historial');
    await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'DIRECCION_GENERAL', areaId: area },
      1,
    );
    const res = await api().get(`/api/v1/usuarios/${u.id}/asignaciones`).set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[1].registradaPor).toBe('contrato.admin');
    cumple(res);

    const noExiste = await api()
      .get(`/api/v1/usuarios/${INEXISTENTE}/asignaciones`)
      .set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('PUT /usuarios/{id}/estado', () => {
  test('200, 409 (desactivarse a sí mismo), 412 y 428', async () => {
    const u = await nuevo('contrato.estado');
    const ok = await modificar('put', `/usuarios/${u.id}/estado`, { estado: 'DESACTIVADO' }, 1);
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('DESACTIVADO');
    cumple(ok);

    const leido = await api().get(`/api/v1/usuarios/${adminId}`).set('Cookie', admin);
    const propio = await modificar(
      'put',
      `/usuarios/${adminId}/estado`,
      { estado: 'DESACTIVADO' },
      leido.body.version as number,
    );
    expect(propio.status).toBe(409);
    cumple(propio);

    const viejo = await modificar('put', `/usuarios/${u.id}/estado`, { estado: 'ACTIVO' }, 1);
    expect(viejo.status).toBe(412);
    cumple(viejo);

    const sinVersion = await modificar(
      'put',
      `/usuarios/${u.id}/estado`,
      { estado: 'ACTIVO' },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);
  });
});

describe('PUT /usuarios/{id}/contrasena', () => {
  test('204, 422, 412, 428 y 404', async () => {
    const u = await nuevo('contrato.clave');
    const ok = await modificar(
      'put',
      `/usuarios/${u.id}/contrasena`,
      { contrasenaNueva: 'otra frase larga asignada hoy' },
      1,
    );
    expect(ok.status).toBe(204);
    cumple(ok);

    const corta = await modificar(
      'put',
      `/usuarios/${u.id}/contrasena`,
      { contrasenaNueva: 'corta' },
      2,
    );
    expect(corta.status).toBe(422);
    cumple(corta);

    const viejo = await modificar(
      'put',
      `/usuarios/${u.id}/contrasena`,
      { contrasenaNueva: 'otra frase larga asignada hoy' },
      1,
    );
    expect(viejo.status).toBe(412);
    cumple(viejo);

    const sinVersion = await modificar(
      'put',
      `/usuarios/${u.id}/contrasena`,
      { contrasenaNueva: 'otra frase larga asignada hoy' },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);

    const noExiste = await modificar(
      'put',
      `/usuarios/${INEXISTENTE}/contrasena`,
      { contrasenaNueva: 'otra frase larga asignada hoy' },
      1,
    );
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('GET /areas (lo usa el formulario de usuarios)', () => {
  test('200 con Area[] para cualquier usuario autenticado; filtra por estado', async () => {
    const res = await api()
      .get('/api/v1/areas')
      .query({ estado: 'ACTIVA' })
      .set('Cookie', operador);
    expect(res.status).toBe(200);
    expect(res.body.map((a: { id: string }) => a.id)).toContain(area);
    expect(res.body.map((a: { id: string }) => a.id)).not.toContain(areaCerrada);
    cumple(res);

    const todas = await api().get('/api/v1/areas').set('Cookie', admin);
    expect(todas.body.map((a: { id: string }) => a.id)).toEqual(
      expect.arrayContaining([area, areaCerrada]),
    );

    const sinSesion = await api().get('/api/v1/areas');
    expect(sinSesion.status).toBe(401);
    cumple(sinSesion);
  });
});
