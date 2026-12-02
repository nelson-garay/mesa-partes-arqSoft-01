// T049 — Contrato de POST, GET y DELETE /sesion y PUT /sesion/contrasena contra
// openapi/openapi.yaml (copia de contracts/openapi.yaml).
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
const CLAVE = 'una frase larga para el contrato';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base, { RATE_LIMIT_SESION: '3' });
  await crearUsuarioDePrueba(base, { nombreUsuario: 'contrato.uno', contrasena: CLAVE });
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'contrato.dos',
    contrasena: CLAVE,
    debeCambiar: true,
  });
});

afterAll(async () => {
  await entorno.cerrar();
  await base.cerrar();
});

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

describe('POST /sesion', () => {
  test('200 con SesionActual', async () => {
    const res = await iniciarSesion(entorno.app, 'contrato.uno', CLAVE);
    expect(res.status).toBe(200);
    cumple(res);
  });

  test('400 con la entrada incompleta', async () => {
    const res = await request(entorno.app)
      .post('/api/v1/sesion')
      .set(CSRF)
      .send({ nombreUsuario: 'x' });
    expect(res.status).toBe(400);
    cumple(res);
  });

  test('401 con credenciales inválidas', async () => {
    const res = await iniciarSesion(entorno.app, 'contrato.uno', 'no es la contraseña');
    expect(res.status).toBe(401);
    cumple(res);
  });

  test('429 al superar el límite por IP', async () => {
    const ip = '203.0.113.50';
    for (let i = 0; i < 3; i++) await iniciarSesion(entorno.app, 'nadie', 'clave cualquiera', ip);
    const res = await iniciarSesion(entorno.app, 'nadie', 'clave cualquiera', ip);
    expect(res.status).toBe(429);
    cumple(res);
  });
});

describe('GET y DELETE /sesion', () => {
  test('GET 200 con sesión y 401 sin ella', async () => {
    const cookie = cookieDe(await iniciarSesion(entorno.app, 'contrato.uno', CLAVE));
    const conSesion = await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookie);
    expect(conSesion.status).toBe(200);
    cumple(conSesion);

    const sinSesion = await request(entorno.app).get('/api/v1/sesion');
    expect(sinSesion.status).toBe(401);
    cumple(sinSesion);
  });

  test('DELETE 204 y luego 401', async () => {
    const cookie = cookieDe(await iniciarSesion(entorno.app, 'contrato.uno', CLAVE));
    const cerrar = await request(entorno.app)
      .delete('/api/v1/sesion')
      .set(CSRF)
      .set('Cookie', cookie);
    expect(cerrar.status).toBe(204);
    cumple(cerrar);

    const otraVez = await request(entorno.app)
      .delete('/api/v1/sesion')
      .set(CSRF)
      .set('Cookie', cookie);
    expect(otraVez.status).toBe(401);
    cumple(otraVez);
  });
});

describe('PUT /sesion/contrasena', () => {
  test('400, 422 y 204', async () => {
    const cookie = cookieDe(await iniciarSesion(entorno.app, 'contrato.dos', CLAVE));
    const cambiar = (cuerpo: object) =>
      request(entorno.app)
        .put('/api/v1/sesion/contrasena')
        .set(CSRF)
        .set('Cookie', cookie)
        .send(cuerpo);

    const incompleta = await cambiar({ contrasenaActual: CLAVE });
    expect(incompleta.status).toBe(400);
    cumple(incompleta);

    const corta = await cambiar({ contrasenaActual: CLAVE, contrasenaNueva: 'corta' });
    expect(corta.status).toBe(422);
    cumple(corta);

    const valida = await cambiar({
      contrasenaActual: CLAVE,
      contrasenaNueva: 'otra frase larga y nueva',
    });
    expect(valida.status).toBe(204);
    cumple(valida);
  });

  test('401 sin sesión', async () => {
    const res = await request(entorno.app)
      .put('/api/v1/sesion/contrasena')
      .set(CSRF)
      .send({ contrasenaActual: 'a', contrasenaNueva: 'b' });
    expect(res.status).toBe(401);
    cumple(res);
  });
});
