// T073 — Contrato de POST /historial/verificaciones, GET /historial/verificaciones/{id} y
// POST /historial/alertas/{id}/revision, y de SesionActual con alertasIntegridad, contra
// openapi/openapi.yaml (copia de contracts/openapi.yaml).
import { rm } from 'node:fs/promises';
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../integration/soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../integration/soporte/aplicacion.js';
import { esperarVerificacion } from '../integration/soporte/historial.js';
import { incumplimientosDelContrato } from './soporte/contrato.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let admin: string;
let operador: string;
const CLAVE = 'una frase larga para el contrato';
const INEXISTENTE = '0193a5c2-0000-7000-8000-0000000fffff';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base, {}, { tareas: true });
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'contrato.admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  await crearUsuarioDePrueba(base, { nombreUsuario: 'contrato.operador', contrasena: CLAVE });
  admin = cookieDe(await iniciarSesion(entorno.app, 'contrato.admin', CLAVE));
  operador = cookieDe(await iniciarSesion(entorno.app, 'contrato.operador', CLAVE));
});

afterAll(async () => {
  // Con `?.`: si beforeAll falló a medias, igual se cierra lo que llegó a abrirse.
  await entorno?.cerrar();
  await base?.cerrar();
});

const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);
const pedir = (cookie: string) =>
  request(entorno.app).post('/api/v1/historial/verificaciones').set(CSRF).set('Cookie', cookie);

describe('POST /historial/verificaciones', () => {
  test('202 con Verificacion y Location; 409 mientras está pendiente o en curso', async () => {
    const res = await pedir(admin);
    expect(res.status).toBe(202);
    cumple(res);

    const enCurso = await pedir(admin);
    if (enCurso.status === 409) cumple(enCurso);
    await esperarVerificacion(entorno.app, admin, res.body.id as string);
  });

  test('409 con Problema si ya hay una en curso', async () => {
    const { rows } = await base.superusuario.query<{ id: string }>(
      `INSERT INTO historial.verificacion_integridad (origen, estado)
       VALUES ('PROGRAMADA', 'EN_CURSO') RETURNING id`,
    );
    const res = await pedir(admin);
    await base.superusuario.query(
      `UPDATE historial.verificacion_integridad SET estado = 'ERROR' WHERE id = $1`,
      [rows[0]!.id],
    );
    expect(res.status).toBe(409);
    cumple(res);
  });

  test('403 con Problema para otro rol', async () => {
    const res = await pedir(operador);
    expect(res.status).toBe(403);
    cumple(res);
  });
});

describe('GET /historial/verificaciones/{id}', () => {
  test('200 con Verificacion terminada', async () => {
    const pedida = await pedir(admin);
    await esperarVerificacion(entorno.app, admin, pedida.body.id as string);
    const res = await request(entorno.app)
      .get(`/api/v1/historial/verificaciones/${pedida.body.id}`)
      .set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body.estado).toBe('CORRECTA');
    cumple(res);
  });

  test('404 y 403 con Problema', async () => {
    const noExiste = await request(entorno.app)
      .get(`/api/v1/historial/verificaciones/${INEXISTENTE}`)
      .set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);

    const prohibido = await request(entorno.app)
      .get(`/api/v1/historial/verificaciones/${INEXISTENTE}`)
      .set('Cookie', operador);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });
});

describe('alertas de integridad', () => {
  test('SesionActual con alertasIntegridad, y POST /historial/alertas/{id}/revision 204, 404 y 403', async () => {
    await rm(entorno.config.historial.anclaRuta, { force: true });
    const pedida = await pedir(admin);
    expect((await esperarVerificacion(entorno.app, admin, pedida.body.id as string)).estado).toBe(
      'ERROR',
    );

    const sesion = await iniciarSesion(entorno.app, 'contrato.admin', CLAVE);
    expect(sesion.status).toBe(200);
    expect(sesion.body.alertasIntegridad).toHaveLength(1);
    cumple(sesion);
    const enSesion = await request(entorno.app).get('/api/v1/sesion').set('Cookie', admin);
    cumple(enSesion);
    const alertaId = sesion.body.alertasIntegridad[0].id as string;

    const prohibido = await request(entorno.app)
      .post(`/api/v1/historial/alertas/${alertaId}/revision`)
      .set(CSRF)
      .set('Cookie', operador);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const revisada = await request(entorno.app)
      .post(`/api/v1/historial/alertas/${alertaId}/revision`)
      .set(CSRF)
      .set('Cookie', admin);
    expect(revisada.status).toBe(204);
    cumple(revisada);

    const noExiste = await request(entorno.app)
      .post(`/api/v1/historial/alertas/${INEXISTENTE}/revision`)
      .set(CSRF)
      .set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});
