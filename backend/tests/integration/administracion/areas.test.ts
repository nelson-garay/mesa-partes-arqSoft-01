// T103 — Gestión de áreas de punta a punta en la API, con PostgreSQL real (FR-017 a FR-020,
// FR-035, H4-E1 a H4-E4; research D6). Los tipos de trámite que usan un área se siembran por SQL:
// sus rutas llegan con US5 (la tabla existe desde la Fase 2).
import request from 'supertest';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import {
  CSRF,
  cookieDe,
  crearUsuarioDePrueba,
  iniciarAplicacionDePruebas,
  iniciarSesion,
} from '../soporte/aplicacion.js';
import { cerrar, derivacionEn } from '../soporte/derivaciones.js';

let base: BaseDePruebas;
let entorno: Awaited<ReturnType<typeof iniciarAplicacionDePruebas>>;
let admin: string;
let adminId: string;
let operador: string;
let operadorId: string;
let areaPruebas: string;

const CLAVE = 'una frase larga para las pruebas';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  adminId = await crearUsuarioDePrueba(base, {
    nombreUsuario: 'admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  operadorId = await crearUsuarioDePrueba(base, { nombreUsuario: 'operador', contrasena: CLAVE });
  admin = cookieDe(await iniciarSesion(entorno.app, 'admin', CLAVE));
  operador = cookieDe(await iniciarSesion(entorno.app, 'operador', CLAVE));
  const { rows } = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  areaPruebas = rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

// ---------------------------------------------------------------------------------------------
// Ayudas

const api = () => request(entorno.app);

const registrar = (nombre: string, cookie = admin) =>
  api().post('/api/v1/areas').set(CSRF).set('Cookie', cookie).send({ nombre });

async function nuevaArea(nombre: string) {
  const res = await registrar(nombre);
  expect(res.status).toBe(201);
  return res.body as { id: string; nombre: string; version: number };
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

const cambiarEstado = (id: string, estado: string, version: number) =>
  modificar('put', `/areas/${id}/estado`, { estado }, version);

function crearUsuario(nombreUsuario: string, areaId: string) {
  return api()
    .post('/api/v1/usuarios')
    .set(CSRF)
    .set('Cookie', admin)
    .send({
      nombreUsuario,
      nombreCompleto: `Persona ${nombreUsuario}`,
      rol: 'USUARIO_AREA',
      areaId,
      contrasenaInicial: 'frase inicial asignada por la oficina',
    });
}

/** Tipo de trámite con su condición vigente apuntando al área (sus rutas llegan con US5). */
async function sembrarTipo(nombre: string, areaDestinoId: string, estado = 'ACTIVO') {
  const { rows } = await base.superusuario.query<{ id: string }>(
    `INSERT INTO administracion.tipo_tramite (nombre, estado) VALUES ($1, $2) RETURNING id`,
    [nombre, estado],
  );
  await base.superusuario.query(
    `INSERT INTO administracion.condicion_tipo_tramite
       (tipo_tramite_id, numero_version, costo, plazo_dias_habiles, area_destino_id, vigente_desde, registrada_por)
     VALUES ($1, 1, 0, 5, $2, now() - interval '1 day', $3)`,
    [rows[0]!.id, areaDestinoId, adminId],
  );
  return rows[0]!.id;
}

async function eventos(accion: string, entidadId: string) {
  const { rows } = await base.superusuario.query<{
    actor_id: string;
    entidad_etiqueta: string;
    detalle: Record<string, unknown>;
  }>(
    `SELECT actor_id, entidad_etiqueta, detalle FROM historial.evento
      WHERE accion = $1 AND entidad_id = $2 ORDER BY secuencia`,
    [accion, entidadId],
  );
  return rows;
}

// ---------------------------------------------------------------------------------------------

describe('registrar y editar áreas (H4-E1, H4-E2, FR-017, FR-018)', () => {
  test('201 activa, con ETag y Location; AREA_CREADA con el actor', async () => {
    const res = await registrar('  Mesa de Partes ');
    expect(res.status).toBe(201);
    expect(res.headers.etag).toBe('"1"');
    expect(res.headers.location).toBe(`/api/v1/areas/${res.body.id}`);
    expect(res.body).toMatchObject({ nombre: 'Mesa de Partes', estado: 'ACTIVA', version: 1 });

    const [evento] = await eventos('AREA_CREADA', res.body.id as string);
    expect(evento).toMatchObject({
      actor_id: adminId,
      entidad_etiqueta: 'Mesa de Partes',
      detalle: { nuevo: { nombre: 'Mesa de Partes', estado: 'ACTIVA' } },
    });
  });

  test('409 ante "mesa de partes " o "Mesa de Pártes" si existe "Mesa de Partes" (area.nombre_normalizado)', async () => {
    for (const nombre of ['mesa de partes ', 'MESA DE PÁRTES']) {
      const res = await registrar(nombre);
      expect(res.status).toBe(409);
      expect(res.body.codigo).toBe('NOMBRE_DUPLICADO');
    }
  });

  test('400 por un nombre fuera de 3 a 120 caracteres', async () => {
    expect((await registrar('ab')).status).toBe(400);
    expect((await registrar('x'.repeat(121))).status).toBe(400);
  });

  test('editar registra AREA_EDITADA con el nombre anterior y el nuevo; 409 si choca con otra', async () => {
    const area = await nuevaArea('Secretaria Academica');
    const res = await modificar(
      'patch',
      `/areas/${area.id}`,
      { nombre: 'Secretaría Académica' },
      1,
    );
    expect(res.status).toBe(200);
    expect(res.headers.etag).toBe('"2"');
    expect(res.body).toMatchObject({ nombre: 'Secretaría Académica', version: 2 });
    const [evento] = await eventos('AREA_EDITADA', area.id);
    expect(evento!.detalle).toEqual({
      anterior: { nombre: 'Secretaria Academica' },
      nuevo: { nombre: 'Secretaría Académica' },
    });

    const choque = await modificar('patch', `/areas/${area.id}`, { nombre: 'mesa de partes' }, 2);
    expect(choque.status).toBe(409);
    expect(choque.body.codigo).toBe('NOMBRE_DUPLICADO');
  });

  test('412 por area.version y 428 sin If-Match', async () => {
    const area = await nuevaArea('Dos Pestañas');
    expect(
      (await modificar('patch', `/areas/${area.id}`, { nombre: 'Pestaña Uno' }, 1)).status,
    ).toBe(200);
    const vieja = await modificar('patch', `/areas/${area.id}`, { nombre: 'Pestaña Dos' }, 1);
    expect(vieja.status).toBe(412);
    expect(vieja.body.codigo).toBe('REGISTRO_MODIFICADO');
    expect((await cambiarEstado(area.id, 'DESACTIVADA', 1)).status).toBe(412);
    for (const [metodo, ruta, cuerpo] of [
      ['patch', `/areas/${area.id}`, { nombre: 'Sin Versión' }],
      ['put', `/areas/${area.id}/estado`, { estado: 'DESACTIVADA' }],
    ] as const) {
      const res = await modificar(metodo, ruta, cuerpo, null);
      expect(res.status).toBe(428);
    }
  });

  test('otro rol puede listar y leer, pero no modificar: 403 y ACCESO_DENEGADO (FR-014, FR-015)', async () => {
    expect((await api().get('/api/v1/areas').set('Cookie', operador)).status).toBe(200);
    expect((await api().get(`/api/v1/areas/${areaPruebas}`).set('Cookie', operador)).status).toBe(
      200,
    );
    const intentos = await Promise.all([
      registrar('Área del Operador', operador),
      modificar('patch', `/areas/${areaPruebas}`, { nombre: 'Cambiada' }, 1, operador),
      modificar('put', `/areas/${areaPruebas}/estado`, { estado: 'DESACTIVADA' }, 1, operador),
    ]);
    for (const res of intentos) expect(res.status).toBe(403);
    const { rows } = await base.superusuario.query(
      `SELECT count(*)::int AS n FROM historial.evento WHERE accion = 'ACCESO_DENEGADO' AND actor_id = $1`,
      [operadorId],
    );
    expect(rows[0].n).toBe(3);
  });
});

describe('desactivar un área en uso (H4-E3, H4-E4, FR-019, FR-020)', () => {
  test('409 con las cantidades y sin nombres; reasignados los usuarios y los tipos, se desactiva', async () => {
    const area = await nuevaArea('Área en Uso');
    const enUso = await crearUsuario('trabaja.aqui', area.id);
    expect(enUso.status).toBe(201);
    // Un usuario desactivado no cuenta como "usuario activo".
    const inactivo = await crearUsuario('ya.no.trabaja', area.id);
    await modificar('put', `/usuarios/${inactivo.body.id}/estado`, { estado: 'DESACTIVADO' }, 1);
    const tipoActivo = await sembrarTipo('Constancia de Estudios', area.id);
    await sembrarTipo('Trámite Retirado', area.id, 'DESACTIVADO');

    const res = await cambiarEstado(area.id, 'DESACTIVADA', 1);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      codigo: 'AREA_EN_USO',
      detalle: { usuariosActivos: 1, tiposTramiteActivos: 1 },
    });
    // Minimización de datos: ni nombres de usuario ni de tipos en la respuesta.
    for (const nombre of ['trabaja.aqui', 'Persona trabaja.aqui', 'Constancia de Estudios']) {
      expect(res.text).not.toContain(nombre);
    }

    // El listado filtrado por el área muestra exactamente a quién reasignar (y se registra).
    const listado = await api()
      .get('/api/v1/usuarios')
      .query({ areaId: area.id, estado: 'ACTIVO' })
      .set('Cookie', admin);
    expect(listado.body.elementos.map((u: { nombreUsuario: string }) => u.nombreUsuario)).toEqual([
      'trabaja.aqui',
    ]);
    expect(listado.body.total).toBe(1);

    // Reasignar al usuario y retirar el tipo (su gestión llega con US5): ya se puede desactivar.
    const reasignado = await modificar(
      'put',
      `/usuarios/${enUso.body.id}/asignacion`,
      { rol: 'USUARIO_AREA', areaId: areaPruebas },
      1,
    );
    expect(reasignado.status).toBe(200);
    const todaviaTipo = await cambiarEstado(area.id, 'DESACTIVADA', 1);
    expect(todaviaTipo.body.detalle).toEqual({
      usuariosActivos: 0,
      tiposTramiteActivos: 1,
      derivacionesPendientes: 0,
    });
    await base.superusuario.query(
      `UPDATE administracion.tipo_tramite SET estado = 'DESACTIVADO' WHERE id = $1`,
      [tipoActivo],
    );

    const ok = await cambiarEstado(area.id, 'DESACTIVADA', 1);
    expect(ok.status).toBe(200);
    expect(ok.headers.etag).toBe('"2"');
    expect(ok.body).toMatchObject({ estado: 'DESACTIVADA', version: 2 });
    const [evento] = await eventos('AREA_DESACTIVADA', area.id);
    expect(evento).toMatchObject({
      actor_id: adminId,
      entidad_etiqueta: 'Área en Uso',
      detalle: { anterior: { estado: 'ACTIVA' }, nuevo: { estado: 'DESACTIVADA' } },
    });

    // Ya no se ofrece (FR-019): no aparece entre las activas ni se puede asignar.
    const activas = await api()
      .get('/api/v1/areas')
      .query({ estado: 'ACTIVA' })
      .set('Cookie', admin);
    expect(activas.body.map((a: { id: string }) => a.id)).not.toContain(area.id);
    const asignar = await crearUsuario('llega.tarde', area.id);
    expect(asignar.status).toBe(409);
    expect(asignar.body.codigo).toBe('AREA_DESACTIVADA');

    // Sigue en el historial de asignaciones del usuario que estuvo allí (FR-031).
    const historial = await api()
      .get(`/api/v1/usuarios/${enUso.body.id}/asignaciones`)
      .set('Cookie', admin);
    expect(historial.body.map((a: { area: { nombre: string } }) => a.area.nombre)).toContain(
      'Área en Uso',
    );

    // Se reactiva y registra AREA_ACTIVADA.
    const reactivada = await cambiarEstado(area.id, 'ACTIVA', 2);
    expect(reactivada.status).toBe(200);
    expect(await eventos('AREA_ACTIVADA', area.id)).toHaveLength(1);
  });

  test('el FOR UPDATE evita la carrera entre desactivar el área y asignarla', async () => {
    for (let i = 0; i < 5; i++) {
      const area = await nuevaArea(`Área en Carrera ${i}`);
      const [desactivar, asignar] = await Promise.all([
        cambiarEstado(area.id, 'DESACTIVADA', 1),
        crearUsuario(`carrera.${i}`, area.id),
      ]);
      // Gana uno: o se desactivó y la asignación se rechazó, o se asignó y el área sigue activa.
      expect([
        [200, 409],
        [409, 201],
      ]).toContainEqual([desactivar.status, asignar.status]);

      const { rows } = await base.superusuario.query(
        `SELECT ar.estado,
                (SELECT count(*)::int FROM administracion.asignacion a
                   JOIN administracion.usuario u ON u.id = a.usuario_id
                  WHERE a.area_id = ar.id AND a.vigente_hasta IS NULL AND u.estado = 'ACTIVO') AS usuarios
           FROM administracion.area ar WHERE ar.id = $1`,
        [area.id],
      );
      expect(rows[0].estado === 'DESACTIVADA' && rows[0].usuarios > 0).toBe(false);
    }
  });

  test('en ningún momento queda un usuario activo asignado a un área desactivada', async () => {
    const { rows } = await base.superusuario.query(
      `SELECT count(*)::int AS n FROM administracion.asignacion a
         JOIN administracion.usuario u ON u.id = a.usuario_id
         JOIN administracion.area ar ON ar.id = a.area_id
        WHERE a.vigente_hasta IS NULL AND u.estado = 'ACTIVO' AND ar.estado = 'DESACTIVADA'`,
    );
    expect(rows[0].n).toBe(0);
  });
});

describe('desactivar un área con derivaciones (003, ADR-015, research D16)', () => {
  test.each(['PENDIENTE_RECEPCION', 'RECIBIDA'] as const)(
    'una derivación %s de atención la bloquea; cerrada, se desactiva',
    async (estado) => {
      const area = await nuevaArea(`Área con derivación ${estado}`);
      const derivacion = await derivacionEn(base.app, estado, { area_destino_id: area.id });

      const res = await cambiarEstado(area.id, 'DESACTIVADA', 1);
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        codigo: 'AREA_EN_USO',
        detalle: { usuariosActivos: 0, tiposTramiteActivos: 0, derivacionesPendientes: 1 },
      });

      await cerrar(base.app, derivacion, 'DEVUELTA');
      expect((await cambiarEstado(area.id, 'DESACTIVADA', 1)).status).toBe(200);
    },
  );

  // [PENDIENTE] de validación con el instituto: ver research D16.
  test('una derivación de conocimiento ya recibida no la bloquea', async () => {
    const area = await nuevaArea('Área solo informada');
    await derivacionEn(base.app, 'RECIBIDA', {
      area_destino_id: area.id,
      finalidad: 'CONOCIMIENTO',
    });
    expect((await cambiarEstado(area.id, 'DESACTIVADA', 1)).status).toBe(200);
  });
});
