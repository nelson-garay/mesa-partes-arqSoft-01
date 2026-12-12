// T083 — Desactivar un área con derivaciones archivadas (005, FR-025; ADR-015, research D16): un
// área con SOLO derivaciones archivadas puede desactivarse; con una vigente no archivada, no.
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';
import { derivacionEn } from '../soporte/derivaciones.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let admin: string;
const CLAVE = 'una frase larga para las pruebas';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  admin = cookieDe(await iniciarSesion(entorno.app, 'admin', CLAVE));
});
afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

async function nuevaArea(nombre: string) {
  const res = await request(entorno.app)
    .post('/api/v1/areas')
    .set(CSRF)
    .set('Cookie', admin)
    .send({ nombre });
  expect(res.status).toBe(201);
  return res.body as { id: string; version: number };
}

const desactivar = (id: string, version: number) =>
  request(entorno.app)
    .put(`/api/v1/areas/${id}/estado`)
    .set(CSRF)
    .set('Cookie', admin)
    .set('If-Match', `"${version}"`)
    .send({ estado: 'DESACTIVADA' });

const archivar = (expedienteId: string) =>
  base.app.query('UPDATE derivacion.derivacion SET archivada_en = now() WHERE expediente_id = $1', [
    expedienteId,
  ]);

test.each(['PENDIENTE_RECEPCION', 'RECIBIDA'] as const)(
  'una derivación %s de atención ARCHIVADA ya no bloquea desactivar el área',
  async (estado) => {
    const area = await nuevaArea(`Área archivada ${estado}`);
    const expedienteId = crypto.randomUUID();
    await derivacionEn(base.app, estado, { expediente_id: expedienteId, area_destino_id: area.id });
    // Antes de archivar, la bloquea.
    const antes = await desactivar(area.id, area.version);
    expect(antes.status).toBe(409);
    expect(antes.body.codigo).toBe('AREA_EN_USO');
    await archivar(expedienteId);
    expect((await desactivar(area.id, area.version)).status).toBe(200);
  },
);

test('con una archivada y otra vigente sin archivar, sigue bloqueada (cuenta solo la vigente)', async () => {
  const area = await nuevaArea('Área con una archivada y una vigente');
  const archivada = crypto.randomUUID();
  await derivacionEn(base.app, 'RECIBIDA', { expediente_id: archivada, area_destino_id: area.id });
  await derivacionEn(base.app, 'RECIBIDA', { area_destino_id: area.id });
  await archivar(archivada);
  const res = await desactivar(area.id, area.version);
  expect(res.status).toBe(409);
  expect(res.body.detalle).toMatchObject({ derivacionesPendientes: 1 });
});
