// T115 — Caché del catálogo en Redis (ADR-006, research D7; patrón Decorator): los tipos
// ofrecibles y las áreas activas se leen de Redis; las claves se borran solo DESPUÉS de confirmar
// el cambio; si Redis no responde, se consulta PostgreSQL sin error.
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import { pino } from 'pino';
import { createClient } from 'redis';
import request from 'supertest';
import {
  CLAVE_AREAS_ACTIVAS,
  CLAVE_OFRECIBLES,
  CachedCatalogoRepository,
} from '../../../src/modules/administracion/infrastructure/cached-catalogo.repository.js';
import { PostgresTipoTramiteRepository } from '../../../src/modules/administracion/infrastructure/postgres-tipo-tramite.repository.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';

let base: BaseDePruebas;
let contenedorRedis: StartedRedisContainer;
let redis: ReturnType<typeof clienteRedis>;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let admin: string;
let areaPruebas: string;
const CLAVE = 'una frase larga para las pruebas';

/** Como en main.ts: sin cola sin conexión, para que una caché caída falle de inmediato. */
function clienteRedis(url: string) {
  const cliente = createClient({
    url,
    disableOfflineQueue: true,
    socket: { reconnectStrategy: () => 200 },
  });
  cliente.on('error', () => undefined);
  return cliente;
}

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  contenedorRedis = await new RedisContainer('redis:8-alpine').start();
  redis = clienteRedis(contenedorRedis.getConnectionUrl());
  await redis.connect();
  entorno = await iniciarAplicacionDePruebas(base, {}, { cache: redis });
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  admin = cookieDe(await iniciarSesion(entorno.app, 'admin', CLAVE));
  const { rows } = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  areaPruebas = rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  if (redis?.isOpen) redis.destroy();
  await contenedorRedis?.stop();
  await base?.cerrar();
});

const api = () => request(entorno.app);

async function registrarTipo(nombre: string) {
  const res = await api().post('/api/v1/tipos-tramite').set(CSRF).set('Cookie', admin).send({
    nombre,
    requisitos: [],
    costo: '0',
    plazoDiasHabiles: 5,
    areaDestinoId: areaPruebas,
  });
  expect(res.status).toBe(201);
  return res.body as { id: string };
}

const nombresOfrecibles = async () =>
  (
    (await api().get('/api/v1/tipos-tramite/ofrecibles').set('Cookie', admin)).body as Array<{
      nombre: string;
    }>
  ).map((t) => t.nombre);

const nombresAreasActivas = async () =>
  (
    (await api().get('/api/v1/areas').query({ estado: 'ACTIVA' }).set('Cookie', admin))
      .body as Array<{ nombre: string }>
  ).map((a) => a.nombre);

test('los ofrecibles se leen de Redis y la clave se borra al confirmar un cambio', async () => {
  const tipo = await registrarTipo('Constancia en Caché');
  expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(0);
  expect(await nombresOfrecibles()).toContain('Constancia en Caché');
  expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(1);
  expect(await redis.ttl(CLAVE_OFRECIBLES)).toBeGreaterThan(290);

  // Un cambio hecho por fuera del sistema no se ve: la lista viene de Redis.
  await base.superusuario.query(
    `UPDATE administracion.tipo_tramite SET nombre = 'Cambiado por Fuera' WHERE id = $1`,
    [tipo.id],
  );
  expect(await nombresOfrecibles()).toContain('Constancia en Caché');

  // Un cambio por el sistema borra la clave tras confirmar: la siguiente lectura va a PostgreSQL.
  const res = await api()
    .put(`/api/v1/tipos-tramite/${tipo.id}/estado`)
    .set(CSRF)
    .set('Cookie', admin)
    .set('If-Match', '"1"')
    .send({ estado: 'DESACTIVADO' });
  expect(res.status).toBe(200);
  expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(0);
  const despues = await nombresOfrecibles();
  expect(despues).not.toContain('Constancia en Caché');
  expect(despues).not.toContain('Cambiado por Fuera');
});

test('las áreas activas se leen de Redis; registrar o desactivar un área borra la clave', async () => {
  expect(await nombresAreasActivas()).toContain('Área de Pruebas');
  expect(await redis.exists(CLAVE_AREAS_ACTIVAS)).toBe(1);

  await base.superusuario.query(
    `INSERT INTO administracion.area (nombre) VALUES ('Área Insertada por Fuera')`,
  );
  expect(await nombresAreasActivas()).not.toContain('Área Insertada por Fuera');

  const nueva = await api()
    .post('/api/v1/areas')
    .set(CSRF)
    .set('Cookie', admin)
    .send({ nombre: 'Área por la API' });
  expect(nueva.status).toBe(201);
  expect(await redis.exists(CLAVE_AREAS_ACTIVAS)).toBe(0);
  expect(await nombresAreasActivas()).toEqual(
    expect.arrayContaining(['Área por la API', 'Área Insertada por Fuera']),
  );

  // Desactivar un área también cambia los ofrecibles (FR-025): borra ambas claves.
  await nombresOfrecibles();
  const desactivar = await api()
    .put(`/api/v1/areas/${nueva.body.id}/estado`)
    .set(CSRF)
    .set('Cookie', admin)
    .set('If-Match', '"1"')
    .send({ estado: 'DESACTIVADA' });
  expect(desactivar.status).toBe(200);
  expect(await redis.exists([CLAVE_AREAS_ACTIVAS, CLAVE_OFRECIBLES])).toBe(0);
});

test('si la transacción se revierte, la clave NO se borra (se borra solo después de confirmar)', async () => {
  const tipo = await registrarTipo('Trámite Revertido');
  await nombresOfrecibles();
  expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(1);

  const logger = pino({ level: 'silent' });
  const uow = new UnidadDeTrabajoPg(base.app, logger);
  const decorado = new CachedCatalogoRepository(
    new PostgresTipoTramiteRepository(base.app),
    redis,
    uow,
    logger,
  );
  const actual = (await decorado.obtener(tipo.id))!;

  await expect(
    uow.ejecutar(async () => {
      await decorado.actualizar(actual.desactivar());
      // Mientras la transacción sigue abierta, la clave sigue ahí.
      expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(1);
      throw new Error('falla después de escribir');
    }),
  ).rejects.toThrow('falla después de escribir');
  expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(1);

  await uow.ejecutar(() => decorado.actualizar(actual.desactivar()).then(() => undefined));
  expect(await redis.exists(CLAVE_OFRECIBLES)).toBe(0);
});

test('si Redis no responde, se consulta PostgreSQL sin error', async () => {
  // Un cliente apuntando a un Redis que se detiene: los comandos fallan de inmediato.
  const efimero = await new RedisContainer('redis:8-alpine').start();
  const caido = clienteRedis(efimero.getConnectionUrl());
  await caido.connect();
  const otro = await iniciarAplicacionDePruebas(base, {}, { cache: caido });
  try {
    await efimero.stop();
    const cookie = cookieDe(await iniciarSesion(otro.app, 'admin', CLAVE));
    const inicio = Date.now();
    const lista = await request(otro.app)
      .get('/api/v1/tipos-tramite/ofrecibles')
      .set('Cookie', cookie);
    expect(lista.status).toBe(200);
    const areas = await request(otro.app)
      .get('/api/v1/areas')
      .query({ estado: 'ACTIVA' })
      .set('Cookie', cookie);
    expect(areas.status).toBe(200);
    expect(areas.body.map((a: { nombre: string }) => a.nombre)).toContain('Área de Pruebas');
    // Las escrituras tampoco fallan aunque no se pueda borrar la clave.
    const nuevo = await request(otro.app)
      .post('/api/v1/tipos-tramite')
      .set(CSRF)
      .set('Cookie', cookie)
      .send({
        nombre: 'Sin Caché',
        requisitos: [],
        costo: '0',
        plazoDiasHabiles: 1,
        areaDestinoId: areaPruebas,
      });
    expect(nuevo.status).toBe(201);
    // Sin esperar a que Redis responda (no hay reintentos colgados).
    expect(Date.now() - inicio).toBeLessThan(5_000);
  } finally {
    await otro.cerrar();
    if (caido.isOpen) caido.destroy();
  }
});
