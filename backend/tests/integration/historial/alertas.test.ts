// T071 — Alertas de integridad (FR-029, H2-E6): aparecen en POST /sesion y GET /sesion solo a
// los administradores, hasta que uno las marca como revisadas; la revisión queda en el historial
// (data-model.md › alerta_integridad.revisada_por, alerta_integridad.revisada_en).
import { rm } from 'node:fs/promises';
import request from 'supertest';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { verificarAhora } from '../soporte/historial.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
const CLAVE = 'una clave larga para las alertas';
const ids: Record<string, string> = {};

interface AlertaJson {
  id: string;
  verificacionId: string;
  creadaEn: string;
  estado: string;
  primeraSecuenciaAfectada: number | null;
  hallazgos: string[];
}

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base, {}, { tareas: true });
  for (const [nombre, rol] of [
    ['admin.uno', 'ADMINISTRADOR_SISTEMA'],
    ['admin.dos', 'ADMINISTRADOR_SISTEMA'],
    ['operador.a', 'OPERADOR_MESA_PARTES'],
  ] as const) {
    ids[nombre] = await crearUsuarioDePrueba(base, {
      nombreUsuario: nombre,
      contrasena: CLAVE,
      rol,
    });
  }
});

afterAll(async () => {
  // Con `?.`: si beforeAll falló a medias, igual se cierra lo que llegó a abrirse.
  await entorno?.cerrar();
  await base?.cerrar();
});

const ingresar = (nombre: string) => iniciarSesion(entorno.app, nombre, CLAVE);

test('sin alertas, los administradores reciben una lista vacía y los demás roles, nada', async () => {
  const admin = await ingresar('admin.uno');
  expect(admin.status).toBe(200);
  expect(admin.body.alertasIntegridad).toEqual([]);

  const operador = await ingresar('operador.a');
  expect(operador.status).toBe(200);
  expect(operador.body).not.toHaveProperty('alertasIntegridad');
});

test('una verificación con ERROR alerta a todos los administradores hasta que uno la revisa', async () => {
  const cookieUno = cookieDe(await ingresar('admin.uno'));
  // Sin el ancla, la verificación no puede confirmar la integridad: ERROR y alerta (FR-029).
  await rm(entorno.config.historial.anclaRuta, { force: true });
  const verificacion = await verificarAhora(entorno.app, cookieUno);
  expect(verificacion.estado).toBe('ERROR');

  // Al iniciar sesión, cada administrador la ve con el motivo.
  const dos = await ingresar('admin.dos');
  const alertas = dos.body.alertasIntegridad as AlertaJson[];
  expect(alertas).toEqual([
    {
      id: expect.any(String),
      verificacionId: verificacion.id,
      creadaEn: expect.any(String),
      estado: 'ERROR',
      primeraSecuenciaAfectada: null,
      hallazgos: ['SIN_ANCLA'],
    },
  ]);
  const cookieDos = cookieDe(dos);
  const enSesion = await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookieDos);
  expect(enSesion.body.alertasIntegridad).toHaveLength(1);

  // El operador no la ve, ni puede marcarla como revisada.
  const operador = await ingresar('operador.a');
  expect(operador.body).not.toHaveProperty('alertasIntegridad');
  const prohibido = await request(entorno.app)
    .post(`/api/v1/historial/alertas/${alertas[0]!.id}/revision`)
    .set(CSRF)
    .set('Cookie', cookieDe(operador));
  expect(prohibido.status).toBe(403);

  // Uno de los administradores la revisa: deja de mostrarse a todos.
  const revision = await request(entorno.app)
    .post(`/api/v1/historial/alertas/${alertas[0]!.id}/revision`)
    .set(CSRF)
    .set('Cookie', cookieUno);
  expect(revision.status).toBe(204);

  const despues = await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookieDos);
  expect(despues.body.alertasIntegridad).toEqual([]);
  expect((await ingresar('admin.uno')).body.alertasIntegridad).toEqual([]);

  // Quién y cuándo, en la alerta y en el historial.
  const { rows } = await base.superusuario.query<{ revisada_por: string; revisada_en: Date }>(
    'SELECT revisada_por, revisada_en FROM historial.alerta_integridad WHERE id = $1',
    [alertas[0]!.id],
  );
  expect(rows[0]!.revisada_por).toBe(ids['admin.uno']);
  expect(rows[0]!.revisada_en).toBeInstanceOf(Date);

  const evento = await base.superusuario.query<{
    actor_id: string;
    actor_rol: string;
    entidad_id: string;
  }>(
    `SELECT actor_id, actor_rol, entidad_id FROM historial.evento
      WHERE accion = 'ALERTA_INTEGRIDAD_REVISADA'`,
  );
  expect(evento.rows).toEqual([
    { actor_id: ids['admin.uno'], actor_rol: 'ADMINISTRADOR_SISTEMA', entidad_id: alertas[0]!.id },
  ]);
});

test('revisar una alerta inexistente responde 404', async () => {
  const cookie = cookieDe(await ingresar('admin.uno'));
  const res = await request(entorno.app)
    .post('/api/v1/historial/alertas/0193a5c2-0000-7000-8000-0000000fffff/revision')
    .set(CSRF)
    .set('Cookie', cookie);
  expect(res.status).toBe(404);
});
