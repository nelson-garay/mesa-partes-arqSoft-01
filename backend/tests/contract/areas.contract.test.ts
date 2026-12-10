// T104 — Contrato de /areas, /areas/{id} y /areas/{id}/estado contra openapi/openapi.yaml
// (copia de contracts/openapi.yaml), incluido ProblemaAreaEnUso (FR-020).
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../integration/soporte/aplicacion.js';
import { derivacionEn } from '../integration/soporte/derivaciones.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let admin: string;
let operador: string;
let areaPruebas: string;
const CLAVE = 'una frase larga para el contrato';
const INEXISTENTE = '0193a5c2-0000-7000-8000-0000000fffff';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'contrato.admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  await crearUsuarioDePrueba(base, { nombreUsuario: 'contrato.operador', contrasena: CLAVE });
  admin = cookieDe(await iniciarSesion(entorno.app, 'contrato.admin', CLAVE));
  operador = cookieDe(await iniciarSesion(entorno.app, 'contrato.operador', CLAVE));
  const { rows } = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  areaPruebas = rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const api = () => request(entorno.app);
const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

const registrar = (nombre: string, cookie = admin) =>
  api().post('/api/v1/areas').set(CSRF).set('Cookie', cookie).send({ nombre });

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

describe('POST /areas', () => {
  test('201 con Area, ETag y Location; 409 y 403 con Problema', async () => {
    const ok = await registrar('Área del Contrato');
    expect(ok.status).toBe(201);
    expect(ok.headers.etag).toBe('"1"');
    expect(ok.headers.location).toBe(`/api/v1/areas/${ok.body.id}`);
    cumple(ok);

    const repetida = await registrar('área del contrato');
    expect(repetida.status).toBe(409);
    cumple(repetida);

    const prohibida = await registrar('Área Prohibida', operador);
    expect(prohibida.status).toBe(403);
    cumple(prohibida);
  });
});

describe('GET /areas/{id}', () => {
  test('200 con Area y ETag; 404', async () => {
    const ok = await api().get(`/api/v1/areas/${areaPruebas}`).set('Cookie', operador);
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toMatch(/^"\d+"$/);
    cumple(ok);

    const noExiste = await api().get(`/api/v1/areas/${INEXISTENTE}`).set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('PATCH /areas/{id}', () => {
  test('200, 409, 412, 428, 403 y 404', async () => {
    const area = (await registrar('Área a Editar')).body as { id: string };
    const ok = await modificar('patch', `/areas/${area.id}`, { nombre: 'Área Editada' }, 1);
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('"2"');
    cumple(ok);

    const choque = await modificar('patch', `/areas/${area.id}`, { nombre: 'Área de Pruebas' }, 2);
    expect(choque.status).toBe(409);
    cumple(choque);

    const vieja = await modificar('patch', `/areas/${area.id}`, { nombre: 'Otra' }, 1);
    expect(vieja.status).toBe(412);
    cumple(vieja);

    const sinVersion = await modificar('patch', `/areas/${area.id}`, { nombre: 'Otra' }, null);
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);

    const prohibida = await modificar(
      'patch',
      `/areas/${area.id}`,
      { nombre: 'Otra' },
      2,
      operador,
    );
    expect(prohibida.status).toBe(403);
    cumple(prohibida);

    const noExiste = await modificar('patch', `/areas/${INEXISTENTE}`, { nombre: 'Otra' }, 1);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('PUT /areas/{id}/estado', () => {
  test('409 con ProblemaAreaEnUso cuando la usan usuarios activos', async () => {
    const res = await modificar(
      'put',
      `/areas/${areaPruebas}/estado`,
      { estado: 'DESACTIVADA' },
      1,
    );
    expect(res.status).toBe(409);
    expect(res.body.detalle).toEqual({
      usuariosActivos: 2,
      tiposTramiteActivos: 0,
      derivacionesPendientes: 0,
    });
    cumple(res);
  });

  test('200, 412, 428, 403 y 404', async () => {
    const area = (await registrar('Área a Desactivar')).body as { id: string };
    const ok = await modificar('put', `/areas/${area.id}/estado`, { estado: 'DESACTIVADA' }, 1);
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('DESACTIVADA');
    cumple(ok);

    const vieja = await modificar('put', `/areas/${area.id}/estado`, { estado: 'ACTIVA' }, 1);
    expect(vieja.status).toBe(412);
    cumple(vieja);

    const sinVersion = await modificar(
      'put',
      `/areas/${area.id}/estado`,
      { estado: 'ACTIVA' },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);

    const prohibida = await modificar(
      'put',
      `/areas/${area.id}/estado`,
      { estado: 'ACTIVA' },
      2,
      operador,
    );
    expect(prohibida.status).toBe(403);
    cumple(prohibida);

    const noExiste = await modificar(
      'put',
      `/areas/${INEXISTENTE}/estado`,
      { estado: 'ACTIVA' },
      1,
    );
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('PUT /areas/{id}/estado con derivaciones pendientes (003, ADR-015)', () => {
  test('409 AREA_EN_USO con derivacionesPendientes, según el contrato', async () => {
    const area = await registrar('Área con pendientes');
    await derivacionEn(base.app, 'PENDIENTE_RECEPCION', { area_destino_id: area.body.id });
    const res = await modificar(
      'put',
      `/areas/${area.body.id}/estado`,
      { estado: 'DESACTIVADA' },
      1,
    );
    expect(res.status).toBe(409);
    expect(res.body.detalle).toEqual({
      usuariosActivos: 0,
      tiposTramiteActivos: 0,
      derivacionesPendientes: 1,
    });
    cumple(res);
  });
});
