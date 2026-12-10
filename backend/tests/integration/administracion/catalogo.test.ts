// T114 — Catálogo de tipos de trámite de punta a punta en la API, con PostgreSQL real (FR-021 a
// FR-025, SC-008, H5-E1 a H5-E5; research D6, D7).
import request from 'supertest';
import { PostgresTipoTramiteRepository } from '../../../src/modules/administracion/infrastructure/postgres-tipo-tramite.repository.js';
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
let operador: string;
let areaPruebas: string;
let areaMesa: string;

const CLAVE = 'una frase larga para las pruebas';

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  entorno = await iniciarAplicacionDePruebas(base);
  adminId = await crearUsuarioDePrueba(base, {
    nombreUsuario: 'admin',
    contrasena: CLAVE,
    rol: 'ADMINISTRADOR_SISTEMA',
  });
  await crearUsuarioDePrueba(base, { nombreUsuario: 'operador', contrasena: CLAVE });
  admin = cookieDe(await iniciarSesion(entorno.app, 'admin', CLAVE));
  operador = cookieDe(await iniciarSesion(entorno.app, 'operador', CLAVE));
  const pruebas = await base.superusuario.query<{ id: string }>(
    `SELECT id FROM administracion.area WHERE nombre = 'Área de Pruebas'`,
  );
  areaPruebas = pruebas.rows[0]!.id;
  const mesa = await base.superusuario.query<{ id: string }>(
    `INSERT INTO administracion.area (nombre) VALUES ('Mesa de Partes') RETURNING id`,
  );
  areaMesa = mesa.rows[0]!.id;
});

afterAll(async () => {
  await entorno?.cerrar();
  await base?.cerrar();
});

// ---------------------------------------------------------------------------------------------

const api = () => request(entorno.app);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function registrar(nombre: string, cambios: Record<string, unknown> = {}, cookie = admin) {
  return api()
    .post('/api/v1/tipos-tramite')
    .set(CSRF)
    .set('Cookie', cookie)
    .send({
      nombre,
      requisitos: [],
      costo: '0.00',
      plazoDiasHabiles: 5,
      areaDestinoId: areaPruebas,
      ...cambios,
    });
}

async function nuevoTipo(nombre: string, cambios: Record<string, unknown> = {}) {
  const res = await registrar(nombre, cambios);
  expect(res.status).toBe(201);
  return res.body as { id: string; version: number };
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

const condiciones = (cambios: Record<string, unknown> = {}) => ({
  requisitos: [],
  costo: '0.00',
  plazoDiasHabiles: 5,
  areaDestinoId: areaPruebas,
  ...cambios,
});

async function eventos(accion: string, entidadId: string) {
  const { rows } = await base.superusuario.query<{
    actor_id: string;
    detalle: Record<string, unknown>;
  }>(
    `SELECT actor_id, detalle FROM historial.evento WHERE accion = $1 AND entidad_id = $2
      ORDER BY secuencia`,
    [accion, entidadId],
  );
  return rows;
}

const ofrecibles = async (cookie = operador) =>
  (
    (await api().get('/api/v1/tipos-tramite/ofrecibles').set('Cookie', cookie)).body as Array<{
      id: string;
    }>
  ).map((t) => t.id);

// ---------------------------------------------------------------------------------------------

describe('registrar (H5-E1, H5-E2, FR-021, FR-022)', () => {
  test('201 activo, gratuito y sin requisitos, con su versión 1; TIPO_TRAMITE_CREADO', async () => {
    const res = await registrar('  Constancia de Estudios ', { plazoDiasHabiles: 3 });
    expect(res.status).toBe(201);
    expect(res.headers.etag).toBe('"1"');
    expect(res.headers.location).toBe(`/api/v1/tipos-tramite/${res.body.id}`);
    expect(res.body).toMatchObject({
      nombre: 'Constancia de Estudios',
      estado: 'ACTIVO',
      version: 1,
      condicionVigente: {
        numeroVersion: 1,
        requisitos: [],
        costo: '0.00',
        gratuito: true,
        plazoDiasHabiles: 3,
        areaDestino: { id: areaPruebas, nombre: 'Área de Pruebas' },
        vigenteHasta: null,
      },
    });
    const [evento] = await eventos('TIPO_TRAMITE_CREADO', res.body.id as string);
    expect(evento).toMatchObject({
      actor_id: adminId,
      detalle: { nuevo: { nombre: 'Constancia de Estudios', estado: 'ACTIVO' } },
    });
  });

  test('400 indicando cada campo: costo negativo, plazo 0 y área inexistente', async () => {
    const res = await registrar('Trámite Incompleto', {
      costo: '-5',
      plazoDiasHabiles: 0,
      areaDestinoId: '0193a5c2-0000-7000-8000-0000000fffff',
    });
    expect(res.status).toBe(400);
    expect(res.body.errores.map((e: { campo: string }) => e.campo).sort()).toEqual([
      'areaDestinoId',
      'costo',
      'plazoDiasHabiles',
    ]);
  });

  test('409 por tipo_tramite.nombre_normalizado duplicado y por un área destino desactivada', async () => {
    const repetido = await registrar('CONSTANCIA DE ESTUDIOS ');
    expect(repetido.status).toBe(409);
    expect(repetido.body.codigo).toBe('NOMBRE_DUPLICADO');

    const { rows } = await base.superusuario.query<{ id: string }>(
      `INSERT INTO administracion.area (nombre, estado) VALUES ('Área Cerrada', 'DESACTIVADA') RETURNING id`,
    );
    const cerrada = await registrar('Trámite a Área Cerrada', { areaDestinoId: rows[0]!.id });
    expect(cerrada.status).toBe(409);
    expect(cerrada.body.codigo).toBe('AREA_DESACTIVADA');
  });

  test('otro rol: 403 al gestionar, pero puede ver los ofrecibles', async () => {
    expect((await registrar('No Debería', {}, operador)).status).toBe(403);
    expect((await api().get('/api/v1/tipos-tramite').set('Cookie', operador)).status).toBe(403);
    expect(
      (await api().get('/api/v1/tipos-tramite/ofrecibles').set('Cookie', operador)).status,
    ).toBe(200);
  });
});

describe('versiones de las condiciones (H5-E3, FR-023, SC-008)', () => {
  test('cambiar el costo crea la versión 2; la versión de una fecha pasada sigue disponible', async () => {
    const tipo = await nuevoTipo('Certificado de Notas', { requisitos: ['Solicitud simple'] });
    await esperar(20);
    const antes = new Date();
    await esperar(20);

    const res = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/condiciones`,
      condiciones({ requisitos: ['Solicitud simple'], costo: '15.50' }),
      1,
    );
    expect(res.status).toBe(200);
    expect(res.headers.etag).toBe('"2"');
    expect(res.body.condicionVigente).toMatchObject({
      numeroVersion: 2,
      costo: '15.50',
      gratuito: false,
    });

    const versiones = await api()
      .get(`/api/v1/tipos-tramite/${tipo.id}/condiciones`)
      .set('Cookie', admin);
    expect(versiones.status).toBe(200);
    const lista = versiones.body as Array<{
      numeroVersion: number;
      costo: string;
      vigenteDesde: string;
      vigenteHasta: string | null;
    }>;
    expect(lista.map((v) => [v.numeroVersion, v.costo])).toEqual([
      [2, '15.50'],
      [1, '0.00'],
    ]);
    expect(lista[1]!.vigenteHasta).toBe(lista[0]!.vigenteDesde);

    const enElPasado = await api()
      .get(`/api/v1/tipos-tramite/${tipo.id}/condiciones`)
      .query({ vigenteEn: antes.toISOString() })
      .set('Cookie', admin);
    expect(enElPasado.body.map((v: { numeroVersion: number }) => v.numeroVersion)).toEqual([1]);

    // Y con el repositorio, que expone la API pública (condicionesVigentesEn).
    const repositorio = new PostgresTipoTramiteRepository(base.app);
    expect(await repositorio.condicionesVigentesEn(tipo.id, antes)).toMatchObject({
      numeroVersion: 1,
      costo: '0.00',
    });
    expect(await repositorio.condicionesVigentesEn(tipo.id, new Date())).toMatchObject({
      numeroVersion: 2,
    });
    expect(await repositorio.condicionesVigentesEn(tipo.id, new Date('2020-01-01'))).toBeNull();

    const [evento] = await eventos('CONDICIONES_TIPO_TRAMITE_CAMBIADAS', tipo.id);
    expect(evento!.detalle).toMatchObject({
      anterior: { numeroVersion: 1, costo: '0.00', requisitos: ['Solicitud simple'] },
      nuevo: { numeroVersion: 2, costo: '15.50', requisitos: ['Solicitud simple'] },
    });
  });

  test('la exclusión de la base impide versiones superpuestas', async () => {
    const tipo = await nuevoTipo('Duplicado de Carné');
    const codigo = await codigoDeError(() =>
      base.superusuario.query(
        `INSERT INTO administracion.condicion_tipo_tramite
           (tipo_tramite_id, numero_version, costo, plazo_dias_habiles, area_destino_id, vigente_desde, registrada_por)
         VALUES ($1, 2, 1, 1, $2, now() - interval '1 hour', $3)`,
        [tipo.id, areaPruebas, adminId],
      ),
    );
    expect(codigo).toBe('23P01');
  });

  test('renombrar no crea una versión y registra TIPO_TRAMITE_EDITADO', async () => {
    const tipo = await nuevoTipo('Traslado Externo');
    const res = await modificar('patch', `/tipos-tramite/${tipo.id}`, { nombre: 'Traslado' }, 1);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nombre: 'Traslado', version: 2 });
    expect(res.body.condicionVigente.numeroVersion).toBe(1);
    const [evento] = await eventos('TIPO_TRAMITE_EDITADO', tipo.id);
    expect(evento!.detalle).toEqual({
      anterior: { nombre: 'Traslado Externo' },
      nuevo: { nombre: 'Traslado' },
    });
  });

  test('412 por tipo_tramite.version y 428 sin If-Match', async () => {
    const tipo = await nuevoTipo('Dos Pestañas Catálogo');
    expect(
      (await modificar('patch', `/tipos-tramite/${tipo.id}`, { nombre: 'Pestaña Uno' }, 1)).status,
    ).toBe(200);
    for (const [ruta, cuerpo] of [
      [`/tipos-tramite/${tipo.id}`, { nombre: 'Pestaña Dos' }],
      [`/tipos-tramite/${tipo.id}/condiciones`, condiciones({ costo: '1' })],
      [`/tipos-tramite/${tipo.id}/estado`, { estado: 'DESACTIVADO' }],
    ] as const) {
      const metodo = ruta.endsWith(tipo.id) ? 'patch' : 'put';
      const vieja = await modificar(metodo, ruta, cuerpo, 1);
      expect(vieja.status).toBe(412);
      expect((await modificar(metodo, ruta, cuerpo, null)).status).toBe(428);
    }
  });
});

describe('estado y ofrecibles (H5-E4, H5-E5, FR-025)', () => {
  test('desactivado no se ofrece; reactivado vuelve; los eventos guardan anterior y nuevo', async () => {
    const tipo = await nuevoTipo('Constancia de Egresado');
    expect(await ofrecibles()).toContain(tipo.id);

    const desactivar = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/estado`,
      { estado: 'DESACTIVADO' },
      1,
    );
    expect(desactivar.status).toBe(200);
    expect(await ofrecibles()).not.toContain(tipo.id);

    const activar = await modificar(
      'put',
      `/tipos-tramite/${tipo.id}/estado`,
      { estado: 'ACTIVO' },
      2,
    );
    expect(activar.status).toBe(200);
    expect(await ofrecibles()).toContain(tipo.id);
    expect((await eventos('TIPO_TRAMITE_DESACTIVADO', tipo.id))[0]!.detalle).toEqual({
      anterior: { estado: 'ACTIVO' },
      nuevo: { estado: 'DESACTIVADO' },
    });
    expect(await eventos('TIPO_TRAMITE_ACTIVADO', tipo.id)).toHaveLength(1);
  });

  test('la lista ofrecible contiene exactamente los activos con un área destino activa', async () => {
    const enMesa = await nuevoTipo('Trámite en Mesa', { areaDestinoId: areaMesa });
    const inactivo = await nuevoTipo('Trámite Inactivo');
    await modificar('put', `/tipos-tramite/${inactivo.id}/estado`, { estado: 'DESACTIVADO' }, 1);
    // El área destino se desactiva por fuera (su desactivación por la API exige que no la usen).
    await base.superusuario.query(
      `UPDATE administracion.area SET estado = 'DESACTIVADA' WHERE id = $1`,
      [areaMesa],
    );
    try {
      const lista = await ofrecibles();
      expect(lista).not.toContain(enMesa.id);
      expect(lista).not.toContain(inactivo.id);

      const { rows } = await base.superusuario.query<{ id: string }>(
        `SELECT t.id FROM administracion.tipo_tramite t
           JOIN administracion.condicion_tipo_tramite c ON c.tipo_tramite_id = t.id AND c.vigente_hasta IS NULL
           JOIN administracion.area a ON a.id = c.area_destino_id
          WHERE t.estado = 'ACTIVO' AND a.estado = 'ACTIVA'`,
      );
      expect([...lista].sort()).toEqual(rows.map((r) => r.id).sort());

      // 409 al activar un tipo cuya área destino está desactivada.
      await modificar('put', `/tipos-tramite/${enMesa.id}/estado`, { estado: 'DESACTIVADO' }, 1);
      const activar = await modificar(
        'put',
        `/tipos-tramite/${enMesa.id}/estado`,
        { estado: 'ACTIVO' },
        2,
      );
      expect(activar.status).toBe(409);
      expect(activar.body.codigo).toBe('AREA_DESTINO_DESACTIVADA');
    } finally {
      await base.superusuario.query(
        `UPDATE administracion.area SET estado = 'ACTIVA' WHERE id = $1`,
        [areaMesa],
      );
    }
  });

  test('el listado filtra por estado y por el área destino de la condición vigente (FR-020)', async () => {
    const { rows } = await base.superusuario.query<{ id: string }>(
      `INSERT INTO administracion.area (nombre) VALUES ('Secretaría Académica') RETURNING id`,
    );
    const secretaria = rows[0]!.id;
    const t1 = await nuevoTipo('Rectificación de Nombre', { areaDestinoId: secretaria });
    const t2 = await nuevoTipo('Reserva de Matrícula', { areaDestinoId: secretaria });
    // t2 cambia de área destino: ya no cuenta para la secretaría.
    await modificar('put', `/tipos-tramite/${t2.id}/condiciones`, condiciones(), 1);

    const res = await api()
      .get('/api/v1/tipos-tramite')
      .query({ areaDestinoId: secretaria, estado: 'ACTIVO' })
      .set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body.map((t: { id: string }) => t.id)).toEqual([t1.id]);

    // Es lo mismo que cuenta la desactivación del área (FR-020).
    const desactivar = await modificar(
      'put',
      `/areas/${secretaria}/estado`,
      { estado: 'DESACTIVADA' },
      1,
    );
    expect(desactivar.status).toBe(409);
    expect(desactivar.body.detalle).toEqual({
      usuariosActivos: 0,
      tiposTramiteActivos: 1,
      derivacionesPendientes: 0,
    });
  });

  test('GET de un tipo inexistente o con un id inválido responde 404', async () => {
    const inexistente = '0193a5c2-0000-7000-8000-0000000fffff';
    expect(
      (await api().get(`/api/v1/tipos-tramite/${inexistente}`).set('Cookie', admin)).status,
    ).toBe(404);
    expect((await api().get('/api/v1/tipos-tramite/no-es-uuid').set('Cookie', admin)).status).toBe(
      404,
    );
    expect(
      (await api().get(`/api/v1/tipos-tramite/${inexistente}/condiciones`).set('Cookie', admin))
        .status,
    ).toBe(404);
  });
});
