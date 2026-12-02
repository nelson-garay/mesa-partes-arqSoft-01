// T087 — Gestión de usuarios de punta a punta en la API, con PostgreSQL real (FR-008 a FR-016,
// FR-035, SC-003, SC-008; research D6).
import request from 'supertest';
import { PostgresUsuarioRepository } from '../../../src/modules/administracion/infrastructure/postgres-usuario.repository.js';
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
let admin: string;
let adminId: string;
let areaPruebas: string;
let areaMesa: string;
let areaCerrada: string;

const CLAVE = 'una frase larga para las pruebas';
const INICIAL = 'frase inicial que asigna la oficina';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  adminId = await crearUsuarioDePrueba(base, {
    nombreUsuario: 'admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  admin = cookieDe(await iniciarSesion(entorno.app, 'admin', CLAVE));
  const areas = await base.superusuario.query<{ id: string; nombre: string }>(
    `INSERT INTO administracion.area (nombre, estado)
     VALUES ('Mesa de Partes', 'ACTIVA'), ('Área Cerrada', 'DESACTIVADA')
     RETURNING id, nombre`,
  );
  areaMesa = areas.rows.find((a) => a.nombre === 'Mesa de Partes')!.id;
  areaCerrada = areas.rows.find((a) => a.nombre === 'Área Cerrada')!.id;
  const pruebas = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  areaPruebas = pruebas.rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

// ---------------------------------------------------------------------------------------------
// Ayudas

const api = () => request(entorno.app);

function crear(datos: Record<string, unknown>, cookie = admin) {
  return api()
    .post('/api/v1/usuarios')
    .set(CSRF)
    .set('Cookie', cookie)
    .send({
      nombreCompleto: 'Persona de Prueba',
      rol: 'OPERADOR_MESA_PARTES',
      areaId: areaPruebas,
      contrasenaInicial: INICIAL,
      ...datos,
    });
}

function modificar(
  metodo: 'patch' | 'put',
  ruta: string,
  cuerpo: unknown,
  version: number | null,
  cookie = admin,
) {
  const peticion = api()[metodo](`/api/v1${ruta}`).set(CSRF).set('Cookie', cookie);
  if (version !== null) peticion.set('If-Match', `"${version}"`);
  return peticion.send(cuerpo as object);
}

async function crearYObtener(nombreUsuario: string, datos: Record<string, unknown> = {}) {
  const res = await crear({ nombreUsuario, ...datos });
  expect(res.status).toBe(201);
  return res.body as { id: string; version: number; nombreUsuario: string };
}

interface FilaEvento {
  secuencia: string;
  accion: string;
  actor_id: string | null;
  actor_rol: string | null;
  actor_area_nombre: string | null;
  entidad_id: string | null;
  detalle: Record<string, unknown>;
}

async function eventos(accion: string, entidadId?: string): Promise<FilaEvento[]> {
  const { rows } = await base.superusuario.query<FilaEvento>(
    `SELECT secuencia, accion, actor_id, actor_rol, actor_area_nombre, entidad_id, detalle
       FROM historial.evento
      WHERE accion = $1 AND ($2::text IS NULL OR entidad_id = $2)
      ORDER BY secuencia`,
    [accion, entidadId ?? null],
  );
  return rows;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------

describe('crear usuarios (H3-E1, H3-E2)', () => {
  test('201 con ETag y Location; activo, con su asignación y el cambio de contraseña pendiente', async () => {
    const res = await crear({ nombreUsuario: 'operador1', nombreCompleto: 'Operador  Uno' });
    expect(res.status).toBe(201);
    expect(res.headers.etag).toBe('"1"');
    expect(res.headers.location).toBe(`/api/v1/usuarios/${res.body.id}`);
    expect(res.body).toMatchObject({
      nombreUsuario: 'operador1',
      nombreCompleto: 'Operador Uno',
      rol: 'OPERADOR_MESA_PARTES',
      area: { id: areaPruebas, nombre: 'Área de Pruebas' },
      estado: 'ACTIVO',
      debeCambiarContrasena: true,
      bloqueadoHasta: null,
      version: 1,
    });

    const { rows } = await base.superusuario.query(
      `SELECT u.hash_contrasena, a.registrada_por FROM administracion.usuario u
         JOIN administracion.asignacion a ON a.usuario_id = u.id WHERE u.id = $1`,
      [res.body.id],
    );
    expect(rows[0].hash_contrasena).toMatch(/^\$argon2id\$/);
    expect(rows[0].registrada_por).toBe(adminId);

    const [evento] = await eventos('USUARIO_CREADO', res.body.id as string);
    expect(evento).toMatchObject({
      actor_id: adminId,
      actor_rol: 'ADMINISTRADOR_SISTEMA',
      actor_area_nombre: 'Área de Pruebas',
    });
    expect(JSON.stringify(evento!.detalle)).not.toContain(INICIAL);

    // Con la contraseña asignada ingresa, y debe cambiarla.
    const sesion = await iniciarSesion(entorno.app, 'operador1', INICIAL);
    expect(sesion.body.debeCambiarContrasena).toBe(true);
  });

  test('409 por nombre repetido, sin distinguir mayúsculas, aunque el existente esté desactivado', async () => {
    const u = await crearYObtener('repetido');
    const desactivar = await modificar(
      'put',
      `/usuarios/${u.id}/estado`,
      { estado: 'DESACTIVADO' },
      u.version,
    );
    expect(desactivar.status).toBe(200);

    const res = await crear({ nombreUsuario: 'REPETIDO' });
    expect(res.status).toBe(409);
    expect(res.body.codigo).toBe('NOMBRE_DUPLICADO');
  });

  test('400 por formato; 409 con un área desactivada; 422 con una contraseña corta', async () => {
    expect((await crear({ nombreUsuario: 'con espacio' })).status).toBe(400);
    const cerrada = await crear({ nombreUsuario: 'en.area.cerrada', areaId: areaCerrada });
    expect(cerrada.status).toBe(409);
    expect(cerrada.body.codigo).toBe('AREA_DESACTIVADA');
    const corta = await crear({ nombreUsuario: 'clave.corta', contrasenaInicial: 'corta' });
    expect(corta.status).toBe(422);
    expect(corta.body.motivos).toContain('MUY_CORTA');
  });
});

describe('asignaciones en el tiempo (FR-010, FR-012, SC-008)', () => {
  test('la base no admite dos asignaciones que se superpongan para un usuario', async () => {
    const u = await crearYObtener('sin.superposicion');
    const codigo = await codigoDeError(() =>
      base.superusuario.query(
        `INSERT INTO administracion.asignacion (usuario_id, rol, area_id, vigente_desde)
         VALUES ($1, 'USUARIO_AREA', $2, now() - interval '1 hour')`,
        [u.id, areaMesa],
      ),
    );
    expect(codigo).toBe('23P01'); // exclusion_violation
  });

  test('tras dos cambios se obtienen el rol y el área vigentes en cualquier fecha anterior', async () => {
    const u = await crearYObtener('encargos');
    const antesDelPrimero = new Date();
    await esperar(20);
    const primero = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'USUARIO_AREA', areaId: areaMesa },
      1,
    );
    expect(primero.status).toBe(200);
    expect(primero.headers.etag).toBe('"2"');
    expect(primero.body).toMatchObject({ rol: 'USUARIO_AREA', area: { id: areaMesa } });
    await esperar(20);
    const antesDelSegundo = new Date();
    await esperar(20);
    const segundo = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'DIRECCION_GENERAL', areaId: areaPruebas },
      2,
    );
    expect(segundo.status).toBe(200);

    const res = await api().get(`/api/v1/usuarios/${u.id}/asignaciones`).set('Cookie', admin);
    expect(res.status).toBe(200);
    const historial = res.body as Array<{
      rol: string;
      area: { id: string; nombre: string };
      vigenteDesde: string;
      vigenteHasta: string | null;
      registradaPor: string | null;
    }>;
    expect(historial.map((a) => [a.rol, a.area.nombre])).toEqual([
      ['DIRECCION_GENERAL', 'Área de Pruebas'],
      ['USUARIO_AREA', 'Mesa de Partes'],
      ['OPERADOR_MESA_PARTES', 'Área de Pruebas'],
    ]);
    expect(historial.every((a) => a.registradaPor === 'admin')).toBe(true);
    expect(historial[0]!.vigenteHasta).toBeNull();
    // Cada una termina justo cuando empieza la siguiente.
    expect(historial[1]!.vigenteHasta).toBe(historial[0]!.vigenteDesde);
    expect(historial[2]!.vigenteHasta).toBe(historial[1]!.vigenteDesde);

    // Con el listado: la asignación vigente en una fecha es la que la contiene.
    const vigenteEn = (fecha: Date) =>
      historial.find(
        (a) =>
          new Date(a.vigenteDesde) <= fecha &&
          (a.vigenteHasta === null || fecha < new Date(a.vigenteHasta)),
      );
    expect(vigenteEn(antesDelPrimero)?.rol).toBe('OPERADOR_MESA_PARTES');
    expect(vigenteEn(antesDelSegundo)?.rol).toBe('USUARIO_AREA');

    // Y con el repositorio (SC-008).
    const repositorio = new PostgresUsuarioRepository(base.app);
    expect(await repositorio.asignacionVigenteEn(u.id, antesDelPrimero)).toMatchObject({
      rol: 'OPERADOR_MESA_PARTES',
      areaId: areaPruebas,
    });
    expect(await repositorio.asignacionVigenteEn(u.id, antesDelSegundo)).toMatchObject({
      rol: 'USUARIO_AREA',
      areaId: areaMesa,
    });
    expect(await repositorio.asignacionVigenteEn(u.id, new Date())).toMatchObject({
      rol: 'DIRECCION_GENERAL',
      areaId: areaPruebas,
    });
    expect(await repositorio.asignacionVigenteEn(u.id, new Date('2020-01-01'))).toBeNull();

    const cambios = await eventos('ASIGNACION_CAMBIADA', u.id);
    expect(cambios.map((e) => e.detalle)).toEqual([
      expect.objectContaining({
        anterior: {
          rol: 'OPERADOR_MESA_PARTES',
          areaId: areaPruebas,
          areaNombre: 'Área de Pruebas',
        },
        nuevo: { rol: 'USUARIO_AREA', areaId: areaMesa, areaNombre: 'Mesa de Partes' },
      }),
      expect.objectContaining({
        anterior: { rol: 'USUARIO_AREA', areaId: areaMesa, areaNombre: 'Mesa de Partes' },
        nuevo: { rol: 'DIRECCION_GENERAL', areaId: areaPruebas, areaNombre: 'Área de Pruebas' },
      }),
    ]);
  });

  test('los eventos conservan el rol y el área del actor al momento de actuar (FR-013)', async () => {
    const segundoId = await crearUsuarioDePrueba(base, {
      nombreUsuario: 'admin.segundo',
      contrasena: CLAVE,
      rol: 'ADMINISTRADOR_SISTEMA',
    });
    const segundo = cookieDe(await iniciarSesion(entorno.app, 'admin.segundo', CLAVE));
    const res1 = await crear({ nombreUsuario: 'por.el.segundo.1' }, segundo);
    expect(res1.status).toBe(201);

    const actual = await api().get(`/api/v1/usuarios/${segundoId}`).set('Cookie', admin);
    const cambio = await modificar(
      'put',
      `/usuarios/${segundoId}/asignacion`,
      { rol: 'ADMINISTRADOR_SISTEMA', areaId: areaMesa },
      actual.body.version as number,
    );
    expect(cambio.status).toBe(200);

    // Con la misma sesión abierta, actúa ya con el área nueva.
    const res2 = await crear({ nombreUsuario: 'por.el.segundo.2' }, segundo);
    expect(res2.status).toBe(201);

    const [e1] = await eventos('USUARIO_CREADO', res1.body.id as string);
    const [e2] = await eventos('USUARIO_CREADO', res2.body.id as string);
    expect(e1).toMatchObject({ actor_id: segundoId, actor_area_nombre: 'Área de Pruebas' });
    expect(e2).toMatchObject({ actor_id: segundoId, actor_area_nombre: 'Mesa de Partes' });
  });
});

describe('sesiones abiertas y permisos vigentes (FR-008, FR-014)', () => {
  test('un usuario desactivado con la sesión abierta recibe 401 en su siguiente petición', async () => {
    const u = await crearYObtener('se.desactiva');
    // Cambia la contraseña asignada para tener una sesión de trabajo normal.
    const inicio = cookieDe(await iniciarSesion(entorno.app, 'se.desactiva', INICIAL));
    await api()
      .put('/api/v1/sesion/contrasena')
      .set(CSRF)
      .set('Cookie', inicio)
      .send({ contrasenaActual: INICIAL, contrasenaNueva: CLAVE })
      .expect(204);
    const abierta = cookieDe(await iniciarSesion(entorno.app, 'se.desactiva', CLAVE));
    expect((await api().get('/api/v1/sesion').set('Cookie', abierta)).status).toBe(200);

    const actual = await api().get(`/api/v1/usuarios/${u.id}`).set('Cookie', admin);
    const res = await modificar(
      'put',
      `/usuarios/${u.id}/estado`,
      { estado: 'DESACTIVADO' },
      actual.body.version as number,
    );
    expect(res.status).toBe(200);
    expect(res.body.estado).toBe('DESACTIVADO');

    const siguiente = await api().get('/api/v1/sesion').set('Cookie', abierta);
    expect(siguiente.status).toBe(401);
    const { rows } = await base.superusuario.query(
      `SELECT count(*) FILTER (WHERE cerrada_en IS NULL)::int AS abiertas,
              count(*) FILTER (WHERE motivo_cierre = 'USUARIO_DESACTIVADO')::int AS por_desactivacion
         FROM administracion.sesion WHERE usuario_id = $1`,
      [u.id],
    );
    // Las dos sesiones abiertas (la del cambio de contraseña y la de trabajo).
    expect(rows[0]).toEqual({ abiertas: 0, por_desactivacion: 2 });
    expect((await iniciarSesion(entorno.app, 'se.desactiva', CLAVE)).status).toBe(401);

    const [evento] = await eventos('USUARIO_DESACTIVADO', u.id);
    expect(evento!.detalle).toMatchObject({
      anterior: { estado: 'ACTIVO' },
      nuevo: { estado: 'DESACTIVADO' },
    });

    // Reactivado, vuelve a ingresar (H3-E5).
    const reactivar = await modificar(
      'put',
      `/usuarios/${u.id}/estado`,
      { estado: 'ACTIVO' },
      res.body.version as number,
    );
    expect(reactivar.status).toBe(200);
    expect((await iniciarSesion(entorno.app, 'se.desactiva', CLAVE)).status).toBe(200);
    expect(await eventos('USUARIO_ACTIVADO', u.id)).toHaveLength(1);
  });

  test('un no administrador recibe 403 y se registra ACCESO_DENEGADO (H3-E6, FR-015, SC-003)', async () => {
    const id = await crearUsuarioDePrueba(base, {
      nombreUsuario: 'operador.curioso',
      contrasena: CLAVE,
    });
    const cookie = cookieDe(await iniciarSesion(entorno.app, 'operador.curioso', CLAVE));
    const intentos = [
      api().get('/api/v1/usuarios').set('Cookie', cookie),
      api().get(`/api/v1/usuarios/${adminId}`).set('Cookie', cookie),
      crear({ nombreUsuario: 'no.deberia' }, cookie),
      modificar('put', `/usuarios/${id}/estado`, { estado: 'DESACTIVADO' }, 1, cookie),
    ];
    for (const res of await Promise.all(intentos)) {
      expect(res.status).toBe(403);
      expect(res.body.codigo).toBe('ACCESO_DENEGADO');
    }
    const denegados = (await eventos('ACCESO_DENEGADO')).filter((e) => e.actor_id === id);
    expect(denegados).toHaveLength(4);
    expect(denegados[0]).toMatchObject({ actor_rol: 'OPERADOR_MESA_PARTES' });
    expect(denegados.map((e) => e.detalle.ruta)).toEqual(
      expect.arrayContaining(['/api/v1/usuarios', `/api/v1/usuarios/${id}/estado`]),
    );
    expect(
      (
        await base.superusuario.query(
          `SELECT 1 FROM administracion.usuario WHERE nombre_usuario = 'no.deberia'`,
        )
      ).rowCount,
    ).toBe(0);
  });

  test('tras cambiarle el rol con la sesión abierta se aplican los permisos vigentes', async () => {
    const id = await crearUsuarioDePrueba(base, { nombreUsuario: 'asciende', contrasena: CLAVE });
    const cookie = cookieDe(await iniciarSesion(entorno.app, 'asciende', CLAVE));
    expect((await api().get('/api/v1/usuarios').set('Cookie', cookie)).status).toBe(403);

    const cambio = await modificar(
      'put',
      `/usuarios/${id}/asignacion`,
      { rol: 'ADMINISTRADOR_SISTEMA', areaId: areaPruebas },
      1,
    );
    expect(cambio.status).toBe(200);
    expect((await api().get('/api/v1/usuarios').set('Cookie', cookie)).status).toBe(200);

    const atras = await modificar(
      'put',
      `/usuarios/${id}/asignacion`,
      { rol: 'USUARIO_AREA', areaId: areaPruebas },
      2,
    );
    expect(atras.status).toBe(200);
    expect((await api().get('/api/v1/usuarios').set('Cookie', cookie)).status).toBe(403);
  });
});

describe('bloqueo optimista (research D6, quickstart escenario 12)', () => {
  test('412 si la versión no coincide y 428 si falta If-Match', async () => {
    const u = await crearYObtener('dos.pestanas');
    const lectura = await api().get(`/api/v1/usuarios/${u.id}`).set('Cookie', admin);
    expect(lectura.headers.etag).toBe('"1"');

    const primera = await modificar(
      'patch',
      `/usuarios/${u.id}`,
      { nombreCompleto: 'Pestaña Uno' },
      1,
    );
    expect(primera.status).toBe(200);
    expect(primera.headers.etag).toBe('"2"');

    const segunda = await modificar(
      'patch',
      `/usuarios/${u.id}`,
      { nombreCompleto: 'Pestaña Dos' },
      1,
    );
    expect(segunda.status).toBe(412);
    expect(segunda.body.codigo).toBe('REGISTRO_MODIFICADO');

    for (const [metodo, ruta, cuerpo] of [
      ['patch', `/usuarios/${u.id}`, { nombreCompleto: 'Sin versión' }],
      ['put', `/usuarios/${u.id}/asignacion`, { rol: 'USUARIO_AREA', areaId: areaMesa }],
      ['put', `/usuarios/${u.id}/estado`, { estado: 'DESACTIVADO' }],
      ['put', `/usuarios/${u.id}/contrasena`, { contrasenaNueva: 'otra frase larga asignada' }],
    ] as const) {
      const res = await modificar(metodo, ruta, cuerpo, null);
      expect(res.status).toBe(428);
      expect(res.body.codigo).toBe('FALTA_IF_MATCH');
    }

    const final = await api().get(`/api/v1/usuarios/${u.id}`).set('Cookie', admin);
    expect(final.body).toMatchObject({ nombreCompleto: 'Pestaña Uno', version: 2 });
    const [editado] = await eventos('USUARIO_EDITADO', u.id);
    expect(editado!.detalle).toEqual({
      anterior: { nombreCompleto: 'Persona de Prueba' },
      nuevo: { nombreCompleto: 'Pestaña Uno' },
    });
  });
});

describe('lo que hace el propio usuario no invalida la ficha abierta del administrador', () => {
  test('iniciar sesión y cambiar su contraseña no cambian la versión (no hay 412)', async () => {
    const u = await crearYObtener('cambia.su.clave');
    const leida = await api().get(`/api/v1/usuarios/${u.id}`).set('Cookie', admin);
    expect(leida.headers.etag).toBe('"1"');

    // Mientras el administrador tiene la ficha abierta, el usuario ingresa y cambia su contraseña.
    const sesion = cookieDe(await iniciarSesion(entorno.app, 'cambia.su.clave', INICIAL));
    await api()
      .put('/api/v1/sesion/contrasena')
      .set(CSRF)
      .set('Cookie', sesion)
      .send({ contrasenaActual: INICIAL, contrasenaNueva: CLAVE })
      .expect(204);

    const cambio = await modificar(
      'put',
      `/usuarios/${u.id}/asignacion`,
      { rol: 'DIRECCION_GENERAL', areaId: areaPruebas },
      1,
    );
    expect(cambio.status).toBe(200);
    expect(cambio.body).toMatchObject({ debeCambiarContrasena: false, version: 2 });
  });
});

describe('reasignar la contraseña (FR-032)', () => {
  test('204; cierra las sesiones y obliga a cambiarla en el siguiente ingreso', async () => {
    const id = await crearUsuarioDePrueba(base, {
      nombreUsuario: 'olvido.clave',
      contrasena: CLAVE,
    });
    const abierta = cookieDe(await iniciarSesion(entorno.app, 'olvido.clave', CLAVE));
    const nueva = 'frase nueva que dio la oficina';

    const res = await modificar('put', `/usuarios/${id}/contrasena`, { contrasenaNueva: nueva }, 1);
    expect(res.status).toBe(204);
    expect((await api().get('/api/v1/sesion').set('Cookie', abierta)).status).toBe(401);
    expect((await iniciarSesion(entorno.app, 'olvido.clave', CLAVE)).status).toBe(401);
    const ingreso = await iniciarSesion(entorno.app, 'olvido.clave', nueva);
    expect(ingreso.body.debeCambiarContrasena).toBe(true);

    const [evento] = await eventos('CONTRASENA_REASIGNADA', id);
    expect(evento!.detalle).toEqual({ cambioObligatorioPendiente: true, sesionesCerradas: 1 });
    expect(JSON.stringify(evento!.detalle)).not.toContain(nueva);
  });
});

describe('último administrador (FR-016, quickstart escenario 13)', () => {
  test('dos administradores que se desactivan a la vez no dejan el sistema sin administradores', async () => {
    const xId = await crearUsuarioDePrueba(base, {
      nombreUsuario: 'admin.x',
      contrasena: CLAVE,
      rol: 'ADMINISTRADOR_SISTEMA',
    });
    const yId = await crearUsuarioDePrueba(base, {
      nombreUsuario: 'admin.y',
      contrasena: CLAVE,
      rol: 'ADMINISTRADOR_SISTEMA',
    });
    const x = cookieDe(await iniciarSesion(entorno.app, 'admin.x', CLAVE));
    const y = cookieDe(await iniciarSesion(entorno.app, 'admin.y', CLAVE));

    // Por un momento, X e Y son los únicos administradores activos.
    const { rows: otros } = await base.superusuario.query<{ id: string }>(
      `UPDATE administracion.usuario u SET estado = 'DESACTIVADO'
         FROM administracion.asignacion a
        WHERE a.usuario_id = u.id AND a.vigente_hasta IS NULL AND a.rol = 'ADMINISTRADOR_SISTEMA'
          AND u.estado = 'ACTIVO' AND u.id NOT IN ($1, $2)
       RETURNING u.id`,
      [xId, yId],
    );
    try {
      const [xDesactivaY, yDesactivaX] = await Promise.all([
        modificar('put', `/usuarios/${yId}/estado`, { estado: 'DESACTIVADO' }, 1, x),
        modificar('put', `/usuarios/${xId}/estado`, { estado: 'DESACTIVADO' }, 1, y),
      ]);
      const estados = [xDesactivaY.status, yDesactivaX.status].sort();
      // Uno gana; el otro recibe 409 (último administrador) o 401 (ya lo desactivaron).
      expect(estados.filter((s) => s === 200)).toHaveLength(1);
      expect(estados.some((s) => s === 409 || s === 401)).toBe(true);

      const { rows } = await base.superusuario.query(
        `SELECT count(*)::int AS n FROM administracion.usuario u
           JOIN administracion.asignacion a ON a.usuario_id = u.id AND a.vigente_hasta IS NULL
          WHERE a.rol = 'ADMINISTRADOR_SISTEMA' AND u.estado = 'ACTIVO'`,
      );
      expect(rows[0].n).toBe(1);

      // Al que queda no se le puede quitar el rol, y no puede desactivarse a sí mismo.
      const [quedaId, queda] = xDesactivaY.status === 200 ? [xId, x] : [yId, y];
      const leido = await api().get(`/api/v1/usuarios/${quedaId}`).set('Cookie', queda);
      const quitarRol = await modificar(
        'put',
        `/usuarios/${quedaId}/asignacion`,
        { rol: 'OPERADOR_MESA_PARTES', areaId: areaPruebas },
        leido.body.version as number,
        queda,
      );
      expect(quitarRol.status).toBe(409);
      expect(quitarRol.body.codigo).toBe('ULTIMO_ADMINISTRADOR');
      const propio = await modificar(
        'put',
        `/usuarios/${quedaId}/estado`,
        { estado: 'DESACTIVADO' },
        leido.body.version as number,
        queda,
      );
      expect(propio.status).toBe(409);
      expect(propio.body.codigo).toBe('NO_PUEDE_DESACTIVARSE');
    } finally {
      await base.superusuario.query(
        `UPDATE administracion.usuario SET estado = 'ACTIVO' WHERE id = ANY($1::uuid[])`,
        [otros.map((o) => o.id)],
      );
    }
  });
});

describe('consultas registradas (FR-035, H3-E8)', () => {
  test('el listado filtra, pagina y registra USUARIOS_CONSULTADOS con los filtros y la página', async () => {
    await crearYObtener('filtro.mesa.1', {
      areaId: areaMesa,
      rol: 'USUARIO_AREA',
      nombreCompleto: 'Rosa Filtro',
    });
    await crearYObtener('filtro.mesa.2', {
      areaId: areaMesa,
      rol: 'USUARIO_AREA',
      nombreCompleto: 'Raúl Filtro',
    });
    await crearYObtener('filtro.mesa.3', { areaId: areaMesa, rol: 'OPERADOR_MESA_PARTES' });

    const res = await api()
      .get('/api/v1/usuarios')
      .query({
        areaId: areaMesa,
        rol: 'USUARIO_AREA',
        estado: 'ACTIVO',
        pagina: 1,
        tamanoPagina: 1,
      })
      .set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.elementos).toHaveLength(1);
    expect(res.body.elementos[0]).toMatchObject({ rol: 'USUARIO_AREA', area: { id: areaMesa } });

    const busqueda = await api()
      .get('/api/v1/usuarios')
      .query({ q: 'filtro' })
      .set('Cookie', admin);
    expect(busqueda.body.elementos.map((u: { nombreUsuario: string }) => u.nombreUsuario)).toEqual(
      expect.arrayContaining(['filtro.mesa.1', 'filtro.mesa.2', 'filtro.mesa.3']),
    );
    const porNombre = await api().get('/api/v1/usuarios').query({ q: 'raúl' }).set('Cookie', admin);
    expect(porNombre.body.elementos.map((u: { nombreUsuario: string }) => u.nombreUsuario)).toEqual(
      ['filtro.mesa.2'],
    );

    const consultas = await eventos('USUARIOS_CONSULTADOS');
    const conFiltros = consultas.find(
      (e) => (e.detalle.filtros as Record<string, unknown>)?.areaId === areaMesa,
    );
    expect(conFiltros).toMatchObject({ actor_id: adminId, actor_rol: 'ADMINISTRADOR_SISTEMA' });
    expect(conFiltros!.detalle).toEqual({
      filtros: { areaId: areaMesa, rol: 'USUARIO_AREA', estado: 'ACTIVO' },
      pagina: 1,
      tamanoPagina: 1,
    });
    // Nunca los datos devueltos.
    expect(JSON.stringify(consultas.map((e) => e.detalle))).not.toContain('Rosa Filtro');
  });

  test('el detalle y las asignaciones registran USUARIO_CONSULTADO con el id consultado', async () => {
    const u = await crearYObtener('consultado', { nombreCompleto: 'Persona Consultada' });
    expect((await api().get(`/api/v1/usuarios/${u.id}`).set('Cookie', admin)).status).toBe(200);
    expect(
      (await api().get(`/api/v1/usuarios/${u.id}/asignaciones`).set('Cookie', admin)).status,
    ).toBe(200);

    const consultas = await eventos('USUARIO_CONSULTADO', u.id);
    expect(consultas.map((e) => e.detalle)).toEqual([
      { recurso: 'DETALLE' },
      { recurso: 'ASIGNACIONES' },
    ]);
    expect(consultas[0]).toMatchObject({ actor_id: adminId });
  });

  test('un usuario inexistente responde 404', async () => {
    const inexistente = '0193a5c2-0000-7000-8000-0000000fffff';
    expect((await api().get(`/api/v1/usuarios/${inexistente}`).set('Cookie', admin)).status).toBe(
      404,
    );
    expect((await api().get('/api/v1/usuarios/no-es-uuid').set('Cookie', admin)).status).toBe(404);
    expect(
      (await api().get(`/api/v1/usuarios/${inexistente}/asignaciones`).set('Cookie', admin)).status,
    ).toBe(404);
  });
});
