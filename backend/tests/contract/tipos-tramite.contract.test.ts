// T116 — Contrato de /tipos-tramite, /tipos-tramite/ofrecibles, /tipos-tramite/{id},
// /tipos-tramite/{id}/condiciones y /tipos-tramite/{id}/estado contra openapi/openapi.yaml.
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
let operador: string;
let area: string;
let areaCerrada: string;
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
  const activa = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  area = activa.rows[0]!.id;
  const cerrada = await base.superusuario.query<{ id: string }>(
    `INSERT INTO administracion.area (nombre) VALUES ('Área que se Cerrará') RETURNING id`,
  );
  areaCerrada = cerrada.rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

const api = () => request(entorno.app);
const cumple = (res: request.Response) => expect(incumplimientosDelContrato(res)).toEqual([]);

const entrada = (cambios: Record<string, unknown> = {}) => ({
  requisitos: ['Solicitud simple'],
  costo: '12.50',
  plazoDiasHabiles: 7,
  areaDestinoId: area,
  ...cambios,
});

const registrar = (nombre: string, cambios: Record<string, unknown> = {}, cookie = admin) =>
  api()
    .post('/api/v1/tipos-tramite')
    .set(CSRF)
    .set('Cookie', cookie)
    .send({ nombre, ...entrada(cambios) });

function modificar(metodo: 'patch' | 'put', ruta: string, cuerpo: object, version: number | null) {
  const peticion = api()[metodo](`/api/v1${ruta}`).set(CSRF).set('Cookie', admin);
  if (version !== null) peticion.set('If-Match', `"${version}"`);
  return peticion.send(cuerpo);
}

describe('/tipos-tramite', () => {
  test('POST: 201 con TipoTramite, ETag y Location; 400, 403 y 409 con Problema', async () => {
    const ok = await registrar('Tipo del Contrato');
    expect(ok.status).toBe(201);
    expect(ok.headers.etag).toBe('"1"');
    expect(ok.headers.location).toBe(`/api/v1/tipos-tramite/${ok.body.id}`);
    cumple(ok);

    const invalido = await registrar('Tipo Inválido', { costo: '-1', plazoDiasHabiles: 0 });
    expect(invalido.status).toBe(400);
    cumple(invalido);

    const prohibido = await registrar('Tipo Prohibido', {}, operador);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);

    const repetido = await registrar('tipo del contrato');
    expect(repetido.status).toBe(409);
    cumple(repetido);
  });

  test('GET: 200 con TipoTramite[] (filtros estado y areaDestinoId); 403 para otro rol', async () => {
    const ok = await api()
      .get('/api/v1/tipos-tramite')
      .query({ estado: 'ACTIVO', areaDestinoId: area })
      .set('Cookie', admin);
    expect(ok.status).toBe(200);
    expect(ok.body.length).toBeGreaterThan(0);
    cumple(ok);

    const prohibido = await api().get('/api/v1/tipos-tramite').set('Cookie', operador);
    expect(prohibido.status).toBe(403);
    cumple(prohibido);
  });

  test('GET /ofrecibles: 200 con TipoTramite[] para cualquier usuario autenticado', async () => {
    const res = await api().get('/api/v1/tipos-tramite/ofrecibles').set('Cookie', operador);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    cumple(res);
  });
});

describe('/tipos-tramite/{id}', () => {
  test('GET: 200 con ETag; 404', async () => {
    const tipo = (await registrar('Tipo para Leer')).body as { id: string };
    const ok = await api().get(`/api/v1/tipos-tramite/${tipo.id}`).set('Cookie', admin);
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('"1"');
    cumple(ok);

    const noExiste = await api().get(`/api/v1/tipos-tramite/${INEXISTENTE}`).set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });

  test('PATCH: 200, 409, 412 y 428', async () => {
    const tipo = (await registrar('Tipo para Renombrar')).body as { id: string };
    const ok = await modificar(
      'patch',
      `/tipos-tramite/${tipo.id}`,
      { nombre: 'Tipo Renombrado' },
      1,
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('"2"');
    cumple(ok);

    const choque = await modificar(
      'patch',
      `/tipos-tramite/${tipo.id}`,
      { nombre: 'Tipo del Contrato' },
      2,
    );
    expect(choque.status).toBe(409);
    cumple(choque);

    const vieja = await modificar('patch', `/tipos-tramite/${tipo.id}`, { nombre: 'Otro' }, 1);
    expect(vieja.status).toBe(412);
    cumple(vieja);

    const sinVersion = await modificar(
      'patch',
      `/tipos-tramite/${tipo.id}`,
      { nombre: 'Otro' },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);
  });
});

describe('/tipos-tramite/{id}/condiciones', () => {
  test('PUT: 200, 400, 409, 412 y 428; GET: 200 con Condiciones[] (y vigenteEn) y 404', async () => {
    const tipo = (await registrar('Tipo con Versiones')).body as { id: string };
    const ok = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/condiciones`,
      entrada({ costo: '0' }),
      1,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.condicionVigente.gratuito).toBe(true);
    cumple(ok);

    const invalida = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/condiciones`,
      entrada({ plazoDiasHabiles: -1 }),
      2,
    );
    expect(invalida.status).toBe(400);
    cumple(invalida);

    const sinCambios = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/condiciones`,
      entrada({ costo: '0' }),
      2,
    );
    expect(sinCambios.status).toBe(409);
    cumple(sinCambios);

    const vieja = await modificar('put', `/tipos-tramite/${tipo.id}/condiciones`, entrada(), 1);
    expect(vieja.status).toBe(412);
    cumple(vieja);

    const sinVersion = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/condiciones`,
      entrada(),
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);

    const versiones = await api()
      .get(`/api/v1/tipos-tramite/${tipo.id}/condiciones`)
      .set('Cookie', admin);
    expect(versiones.status).toBe(200);
    expect(versiones.body).toHaveLength(2);
    cumple(versiones);

    const enFecha = await api()
      .get(`/api/v1/tipos-tramite/${tipo.id}/condiciones`)
      .query({ vigenteEn: new Date().toISOString() })
      .set('Cookie', admin);
    expect(enFecha.status).toBe(200);
    expect(enFecha.body).toHaveLength(1);
    cumple(enFecha);

    const noExiste = await api()
      .get(`/api/v1/tipos-tramite/${INEXISTENTE}/condiciones`)
      .set('Cookie', admin);
    expect(noExiste.status).toBe(404);
    cumple(noExiste);
  });
});

describe('/tipos-tramite/{id}/estado', () => {
  test('PUT: 200, 409 (área destino desactivada), 412 y 428', async () => {
    const tipo = (await registrar('Tipo para Desactivar', { areaDestinoId: areaCerrada })).body as {
      id: string;
    };
    const ok = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/estado`,
      { estado: 'DESACTIVADO' },
      1,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('DESACTIVADO');
    cumple(ok);

    await modificar('put', `/areas/${areaCerrada}/estado`, { estado: 'DESACTIVADA' }, 1);
    const areaCerradaActivar = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/estado`,
      { estado: 'ACTIVO' },
      2,
    );
    expect(areaCerradaActivar.status).toBe(409);
    cumple(areaCerradaActivar);

    const vieja = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/estado`,
      { estado: 'ACTIVO' },
      1,
    );
    expect(vieja.status).toBe(412);
    cumple(vieja);

    const sinVersion = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/estado`,
      { estado: 'ACTIVO' },
      null,
    );
    expect(sinVersion.status).toBe(428);
    cumple(sinVersion);
  });
});
