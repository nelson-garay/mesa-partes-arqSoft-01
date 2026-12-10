// T044 — Administrador inicial (caso límite "primer acceso"): área y usuario con la política
// completa de FR-033, cambio obligatorio (FR-032) y los eventos AREA_CREADA y USUARIO_CREADO
// del actor SISTEMA, encadenados, con su línea en el ancla. Solo se puede ejecutar una vez.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import { crearModuloAdministracion } from '../../../src/modules/administracion/index.js';
import { crearConsultaAcceso } from '../../../src/modules/derivacion/index.js';
import { crearModuloHistorial } from '../../../src/modules/historial/index.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { ContrasenaRechazadaError, ReglaNegocioError } from '../../../src/shared/errores.js';
import { relojDelSistema } from '../../../src/shared/reloj.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';

let base: BaseDePruebas;
let dir: string;
let administracion: Awaited<ReturnType<typeof crearModuloAdministracion>>;

const datos = {
  nombreUsuario: 'admin.ti',
  nombreCompleto: 'Administrador de TI',
  nombreArea: 'Tecnologías de la Información',
  contrasena: 'una frase larga para el primer ingreso',
};

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  dir = await mkdtemp(path.join(os.tmpdir(), 'admin-inicial-'));
  const logger = pino({ level: 'silent' });
  const uow = new UnidadDeTrabajoPg(base.app, logger);
  const historial = crearModuloHistorial({
    pool: base.app,
    uow,
    rutaAncla: path.join(dir, 'anclas.log'),
    logger,
  });
  administracion = await crearModuloAdministracion({
    pool: base.app,
    uow,
    historial,
    reloj: relojDelSistema,
    logger,
    // Parámetros mínimos de Argon2id para que la prueba sea rápida.
    contrasena: { minimo: 15, argon2: { memoriaKib: 8192, iteraciones: 1 } },
    sesion: { inactividadMinutos: 30, duracionMaximaHoras: 12, limitePorIp: 30 },
    bloqueo: { intentos: 5, minutos: 15 },
    derivacionesPendientes: {
      contar: (areaId) => crearConsultaAcceso(base.app).contarPendientesDeAccion(areaId),
    },
  });
});

afterAll(async () => {
  await base.cerrar();
  await rm(dir, { recursive: true, force: true });
});

const contar = async (tabla: string) =>
  Number((await base.superusuario.query(`SELECT count(*) AS n FROM ${tabla}`)).rows[0].n);

test('rechaza una contraseña bloqueada sin crear nada', async () => {
  await expect(
    administracion.crearAdministradorInicial({ ...datos, contrasena: 'hierropozo2026hierropozo' }),
  ).rejects.toBeInstanceOf(ContrasenaRechazadaError);
  await expect(
    administracion.crearAdministradorInicial({
      ...datos,
      contrasena: 'admin.ti y una frase larga',
    }),
  ).rejects.toMatchObject({ motivos: ['IGUAL_AL_USUARIO'] });
  expect(await contar('administracion.usuario')).toBe(0);
  expect(await contar('administracion.area')).toBe(0);
  expect(await contar('historial.evento')).toBe(0);
});

test('crea el área y el administrador con cambio obligatorio y los dos eventos', async () => {
  const { usuarioId, areaId } = await administracion.crearAdministradorInicial(datos);

  const usuario = (
    await base.superusuario.query('SELECT * FROM administracion.usuario WHERE id = $1', [usuarioId])
  ).rows[0];
  expect(usuario.nombre_usuario).toBe('admin.ti');
  expect(usuario.estado).toBe('ACTIVO');
  expect(usuario.debe_cambiar_contrasena).toBe(true);
  expect(usuario.hash_contrasena).toMatch(/^\$argon2id\$/);
  expect(usuario.hash_contrasena_asignada).toBe(usuario.hash_contrasena);

  const asignacion = (
    await base.superusuario.query('SELECT * FROM administracion.asignacion WHERE usuario_id = $1', [
      usuarioId,
    ])
  ).rows;
  expect(asignacion).toHaveLength(1);
  expect(asignacion[0]).toMatchObject({
    rol: 'ADMINISTRADOR_SISTEMA',
    area_id: areaId,
    vigente_hasta: null,
    registrada_por: null,
  });

  const eventos = (
    await base.superusuario.query('SELECT * FROM historial.evento ORDER BY secuencia')
  ).rows;
  expect(eventos.map((e) => [e.accion, e.actor_tipo])).toEqual([
    ['AREA_CREADA', 'SISTEMA'],
    ['USUARIO_CREADO', 'SISTEMA'],
  ]);
  expect(eventos[1].hash_anterior.equals(eventos[0].hash)).toBe(true);
  expect(eventos[1].detalle.nuevo).toMatchObject({
    nombreUsuario: 'admin.ti',
    rol: 'ADMINISTRADOR_SISTEMA',
    areaNombre: 'Tecnologías de la Información',
  });
  // Ninguna contraseña ni hash en el historial (FR-005).
  const textoEventos = JSON.stringify(eventos.map((e) => e.detalle));
  expect(textoEventos).not.toContain(datos.contrasena);
  expect(textoEventos).not.toContain('$argon2id$');

  const ancla = (await readFile(path.join(dir, 'anclas.log'), 'utf8')).trim().split('\n');
  expect(ancla).toHaveLength(2);
});

test('falla si ya existe un administrador', async () => {
  await expect(
    administracion.crearAdministradorInicial({
      ...datos,
      nombreUsuario: 'otro.admin',
      nombreArea: 'Otra Área',
    }),
  ).rejects.toBeInstanceOf(ReglaNegocioError);
  expect(await contar('administracion.usuario')).toBe(1);
  expect(await contar('historial.evento')).toBe(2);
});
