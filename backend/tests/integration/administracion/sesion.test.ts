// T050 — Flujo de sesión de punta a punta en la API, con PostgreSQL real
// (FR-001 a FR-008, FR-032, SC-004; research D2).
import { createHash } from 'node:crypto';
import request from 'supertest';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from '../soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;

const CLAVES = {
  activo: 'clave del usuario activo de prueba',
  desactivado: 'clave del usuario desactivado ya',
  nuevo: 'clave asignada por el administrador',
  elegida: 'mi frase elegida para trabajar',
};

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base, { RATE_LIMIT_SESION: '5' });
  await crearUsuarioDePrueba(base, { nombreUsuario: 'activo', contrasena: CLAVES.activo });
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'desactivado',
    contrasena: CLAVES.desactivado,
    estado: 'DESACTIVADO',
  });
  await crearUsuarioDePrueba(base, {
    nombreUsuario: 'nuevo',
    contrasena: CLAVES.nuevo,
    debeCambiar: true,
  });
});

afterAll(async () => {
  await entorno.cerrar();
  await base.cerrar();
});

test('la cookie __Host-sesion lleva HttpOnly, Secure, SameSite=Strict y Path=/, sin Domain', async () => {
  const res = await iniciarSesion(entorno.app, 'activo', CLAVES.activo);
  expect(res.status).toBe(200);
  const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
    c.startsWith('__Host-sesion='),
  )!;
  expect(cookie).toMatch(/; HttpOnly/i);
  expect(cookie).toMatch(/; Secure/i);
  expect(cookie).toMatch(/; SameSite=Strict/i);
  expect(cookie).toMatch(/; Path=\//i);
  expect(cookie).not.toMatch(/Domain=/i);
  expect(res.body).toMatchObject({
    usuario: {
      nombreUsuario: 'activo',
      rol: 'OPERADOR_MESA_PARTES',
      area: { nombre: 'Área de Pruebas' },
    },
    debeCambiarContrasena: false,
  });
});

test('solo se guarda el SHA-256 del token, nunca el token', async () => {
  const token = cookieDe(await iniciarSesion(entorno.app, 'activo', CLAVES.activo)).split('=')[1]!;
  const sha = createHash('sha256').update(token).digest('hex');
  const { rows } = await base.superusuario.query(
    "SELECT count(*) AS n FROM administracion.sesion WHERE encode(token_hash, 'hex') = $1",
    [sha],
  );
  expect(Number(rows[0].n)).toBe(1);
  const { rows: texto } = await base.superusuario.query(
    'SELECT count(*) AS n FROM administracion.sesion s WHERE s::text LIKE $1',
    [`%${token}%`],
  );
  expect(Number(texto[0].n)).toBe(0);
});

test('sin sesión, toda función interna exige autenticarse (H1-E5)', async () => {
  const res = await request(entorno.app).get('/api/v1/usuarios');
  expect(res.status).toBe(401);
  expect(res.body.codigo).toBe('NO_AUTENTICADO');
});

test('después de cerrar sesión, la misma cookie responde 401 (H1-E4, FR-002)', async () => {
  const cookie = cookieDe(await iniciarSesion(entorno.app, 'activo', CLAVES.activo));
  expect((await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookie)).status).toBe(200);

  const cerrar = await request(entorno.app)
    .delete('/api/v1/sesion')
    .set(CSRF)
    .set('Cookie', cookie);
  expect(cerrar.status).toBe(204);
  expect((cerrar.headers['set-cookie'] as unknown as string[]).join()).toMatch(/__Host-sesion=;/);

  expect((await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookie)).status).toBe(401);
});

test('un usuario desactivado no puede ingresar, con el mismo mensaje (H1-E3, FR-006)', async () => {
  const desactivado = await iniciarSesion(entorno.app, 'desactivado', CLAVES.desactivado);
  const incorrecta = await iniciarSesion(entorno.app, 'activo', 'no es la contraseña del activo');
  const inexistente = await iniciarSesion(entorno.app, 'nadie', 'no existe este usuario');
  for (const res of [desactivado, incorrecta, inexistente]) {
    expect(res.status).toBe(401);
    expect(res.body.detail).toBe('Usuario o contraseña incorrectos.');
  }
});

test('con el cambio pendiente solo se permite la sesión y el cambio de contraseña (H1-E7, FR-032)', async () => {
  const inicio = await iniciarSesion(entorno.app, 'nuevo', CLAVES.nuevo);
  expect(inicio.body.debeCambiarContrasena).toBe(true);
  const cookie = cookieDe(inicio);

  const otraRuta = await request(entorno.app).get('/api/v1/usuarios').set('Cookie', cookie);
  expect(otraRuta.status).toBe(403);
  expect(otraRuta.body.codigo).toBe('CAMBIO_CONTRASENA_REQUERIDO');
  expect((await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookie)).status).toBe(200);

  const cambio = await request(entorno.app)
    .put('/api/v1/sesion/contrasena')
    .set(CSRF)
    .set('Cookie', cookie)
    .send({ contrasenaActual: CLAVES.nuevo, contrasenaNueva: CLAVES.elegida });
  expect(cambio.status).toBe(204);

  // La sesión actual sigue y ya no la restringe el cambio pendiente: ahora decide su rol
  // (un operador no gestiona usuarios).
  const despues = await request(entorno.app).get('/api/v1/usuarios').set('Cookie', cookie);
  expect(despues.status).toBe(403);
  expect(despues.body.codigo).toBe('ACCESO_DENEGADO');
  const sesion = await request(entorno.app).get('/api/v1/sesion').set('Cookie', cookie);
  expect(sesion.body.debeCambiarContrasena).toBe(false);

  // La nueva contraseña sirve; la asignada ya no.
  expect((await iniciarSesion(entorno.app, 'nuevo', CLAVES.elegida)).status).toBe(200);
  expect((await iniciarSesion(entorno.app, 'nuevo', CLAVES.nuevo)).status).toBe(401);
});

test('sin X-Requested-With ni Origin, iniciar sesión responde 403 (CSRF)', async () => {
  const res = await request(entorno.app)
    .post('/api/v1/sesion')
    .send({ nombreUsuario: 'activo', contrasena: CLAVES.activo });
  expect(res.status).toBe(403);
});

test('cada intento queda en el historial con su motivo (FR-004)', async () => {
  const { rows } = await base.superusuario.query<{ accion: string; motivo: string | null }>(
    "SELECT accion, detalle->>'motivo' AS motivo FROM historial.evento WHERE accion LIKE 'INICIO_SESION%'",
  );
  const motivos = rows.filter((r) => r.accion === 'INICIO_SESION_FALLIDO').map((r) => r.motivo);
  expect(motivos).toEqual(
    expect.arrayContaining(['CREDENCIALES_INVALIDAS', 'USUARIO_DESACTIVADO']),
  );
  expect(rows.some((r) => r.accion === 'INICIO_SESION_EXITOSO')).toBe(true);
});

test('ninguna contraseña aparece en usuario, historial ni registros (SC-004)', async () => {
  const usuarios = await base.superusuario.query(
    'SELECT u::text AS fila FROM administracion.usuario u',
  );
  const eventos = await base.superusuario.query('SELECT e::text AS fila FROM historial.evento e');
  const texto = [
    ...usuarios.rows.map((r) => r.fila as string),
    ...eventos.rows.map((r) => r.fila as string),
    ...entorno.registros,
  ].join('\n');
  for (const clave of [...Object.values(CLAVES), 'no es la contraseña del activo']) {
    expect(texto).not.toContain(clave);
  }
});

test('429 al superar RATE_LIMIT_SESION desde una IP; otra IP sigue pudiendo ingresar', async () => {
  const ip = '203.0.113.7';
  for (let i = 0; i < 5; i++) {
    expect((await iniciarSesion(entorno.app, 'nadie', 'clave que no existe', ip)).status).toBe(401);
  }
  const bloqueada = await iniciarSesion(entorno.app, 'activo', CLAVES.activo, ip);
  expect(bloqueada.status).toBe(429);
  expect(bloqueada.body.codigo).toBe('DEMASIADAS_PETICIONES');

  expect((await iniciarSesion(entorno.app, 'activo', CLAVES.activo, '203.0.113.8')).status).toBe(
    200,
  );
});

test('las tablas siguen sin admitir DELETE para la aplicación', async () => {
  expect(await codigoDeError(() => base.app.query('DELETE FROM administracion.sesion'))).toBe(
    '42501',
  );
});
