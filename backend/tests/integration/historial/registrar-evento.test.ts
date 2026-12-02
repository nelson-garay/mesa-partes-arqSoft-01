// T019 — registrarEvento: cadena sin huecos bajo concurrencia, misma transacción que la
// operación (FR-027), inmutabilidad (FR-028), detalle sin contraseñas, corrección de eventos y
// ancla externa tras cada evento confirmado (research D3).
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import { HASH_INICIAL, calcularHuella } from '../../../src/modules/historial/domain/huella.js';
import { crearModuloHistorial, type NuevoEvento } from '../../../src/modules/historial/index.js';
import { clienteActual } from '../../../src/shared/db/pool.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import {
  codigoDeError,
  iniciarBaseDePruebas,
  type BaseDePruebas,
} from '../soporte/base-de-datos.js';

let base: BaseDePruebas;
let uow: UnidadDeTrabajoPg;
let historial: ReturnType<typeof crearModuloHistorial>;
let dirAncla: string;
let rutaAncla: string;

const evento = (cambios: Partial<NuevoEvento> = {}): NuevoEvento => ({
  actor: { tipo: 'SISTEMA' },
  accion: 'AREA_CREADA',
  entidad: { tipo: 'AREA', id: 'area-de-prueba', etiqueta: 'Área de prueba' },
  detalle: { nuevo: { nombre: 'Área de prueba' } },
  ...cambios,
});

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  const logger = pino({ level: 'silent' });
  uow = new UnidadDeTrabajoPg(base.app, logger);
  dirAncla = await mkdtemp(path.join(os.tmpdir(), 'ancla-'));
  rutaAncla = path.join(dirAncla, 'historial', 'anclas.log');
  historial = crearModuloHistorial({ pool: base.app, uow, rutaAncla, logger });
});

afterAll(async () => {
  await base.cerrar();
  await rm(dirAncla, { recursive: true, force: true });
});

interface FilaEvento {
  secuencia: string;
  id: string;
  fecha_hora: Date;
  actor_tipo: string;
  actor_id: string | null;
  actor_nombre_usuario: string | null;
  actor_rol: string | null;
  actor_area_id: string | null;
  actor_area_nombre: string | null;
  accion: string;
  entidad_tipo: string;
  entidad_id: string | null;
  entidad_etiqueta: string | null;
  detalle: Record<string, unknown>;
  evento_corregido_id: string | null;
  hash_anterior: Buffer;
  hash: Buffer;
}

async function eventos(): Promise<FilaEvento[]> {
  const { rows } = await base.superusuario.query<FilaEvento>(
    'SELECT * FROM historial.evento ORDER BY secuencia',
  );
  return rows;
}

async function lineasDelAncla(): Promise<string[]> {
  try {
    return (await readFile(rutaAncla, 'utf8')).split('\n').filter((l) => l !== '');
  } catch {
    return [];
  }
}

test('20 escrituras simultáneas producen una secuencia sin huecos y una cadena válida', async () => {
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => historial.registrarEvento(evento({ detalle: { i } }))),
  );

  const filas = await eventos();
  expect(filas.map((f) => Number(f.secuencia))).toEqual(filas.map((_, i) => i + 1));

  let anterior: Buffer = HASH_INICIAL;
  for (const f of filas) {
    expect(f.hash_anterior.equals(anterior)).toBe(true);
    const recalculado = calcularHuella(anterior, {
      secuencia: BigInt(f.secuencia),
      id: f.id,
      fechaHora: f.fecha_hora,
      actorTipo: f.actor_tipo,
      actorId: f.actor_id,
      actorNombreUsuario: f.actor_nombre_usuario,
      actorRol: f.actor_rol,
      actorAreaId: f.actor_area_id,
      actorAreaNombre: f.actor_area_nombre,
      accion: f.accion,
      entidadTipo: f.entidad_tipo,
      entidadId: f.entidad_id,
      entidadEtiqueta: f.entidad_etiqueta,
      detalle: f.detalle,
      eventoCorregidoId: f.evento_corregido_id,
    });
    expect(f.hash.equals(recalculado)).toBe(true);
    anterior = f.hash;
  }
});

test('los ids de los eventos son uuid v7 y la fecha es la del servidor', async () => {
  const { id, secuencia } = await historial.registrarEvento(evento());
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const fila = (await eventos()).find((f) => BigInt(f.secuencia) === secuencia);
  expect(Math.abs(fila!.fecha_hora.getTime() - Date.now())).toBeLessThan(60_000);
});

test('si el evento falla, también se revierte la operación del llamador (FR-027)', async () => {
  await expect(
    uow.ejecutar(async () => {
      await clienteActual(base.app).query(
        "INSERT INTO administracion.area (nombre) VALUES ('Área que se revierte')",
      );
      await historial.registrarEvento(
        evento({ detalle: { contrasenaNueva: 'no-debe-guardarse' } }),
      );
    }),
  ).rejects.toThrow();

  const { rowCount } = await base.superusuario.query(
    "SELECT 1 FROM administracion.area WHERE nombre = 'Área que se revierte'",
  );
  expect(rowCount).toBe(0);
});

test('la operación y su evento se confirman juntos', async () => {
  const antes = (await eventos()).length;
  await uow.ejecutar(async () => {
    await clienteActual(base.app).query(
      "INSERT INTO administracion.area (nombre) VALUES ('Área confirmada')",
    );
    await historial.registrarEvento(evento());
  });
  expect((await eventos()).length).toBe(antes + 1);
});

test('el rol de la aplicación no puede modificar, borrar ni vaciar eventos (FR-028)', async () => {
  expect(
    await codigoDeError(() => base.app.query("UPDATE historial.evento SET accion = 'X'")),
  ).toBe('42501');
  expect(await codigoDeError(() => base.app.query('DELETE FROM historial.evento'))).toBe('42501');
  expect(await codigoDeError(() => base.app.query('TRUNCATE historial.evento'))).toBe('42501');
});

test('el disparador impide modificar o borrar eventos incluso al superusuario', async () => {
  await expect(base.superusuario.query("UPDATE historial.evento SET accion = 'X'")).rejects.toThrow(
    /inalterable/,
  );
  await expect(base.superusuario.query('DELETE FROM historial.evento')).rejects.toThrow(
    /inalterable/,
  );
});

test('el detalle nunca contiene contraseñas ni hashes, ni siquiera anidados', async () => {
  const antes = (await eventos()).length;
  await expect(
    historial.registrarEvento(evento({ detalle: { contrasena: 'x' } })),
  ).rejects.toThrow();
  await expect(
    historial.registrarEvento(evento({ detalle: { nuevo: { hashContrasena: '$argon2id$...' } } })),
  ).rejects.toThrow();
  await expect(
    historial.registrarEvento(evento({ detalle: { lista: [{ password: 'x' }] } })),
  ).rejects.toThrow();
  expect((await eventos()).length).toBe(antes);
});

test('una corrección debe referenciar un evento existente (FR-028)', async () => {
  await expect(
    historial.registrarEvento(
      evento({ eventoCorregidoId: '0193a5c2-7a10-7c3e-9f00-0000000000ff' }),
    ),
  ).rejects.toThrow(/no existe/);

  const original = await historial.registrarEvento(evento());
  const correccion = await historial.registrarEvento(evento({ eventoCorregidoId: original.id }));
  const fila = (await eventos()).find((f) => f.id === correccion.id);
  expect(fila?.evento_corregido_id).toBe(original.id);
});

test('tras confirmar se anexa una línea al ancla por evento, y tras revertir ninguna', async () => {
  const antes = await lineasDelAncla();
  const registrado = await historial.registrarEvento(evento());
  const despues = await lineasDelAncla();
  expect(despues).toHaveLength(antes.length + 1);

  const fila = (await eventos()).find((f) => f.id === registrado.id)!;
  expect(despues).toContain(
    `${fila.fecha_hora.toISOString()}|${fila.secuencia}|${fila.hash.toString('hex')}`,
  );

  await expect(
    uow.ejecutar(async () => {
      await historial.registrarEvento(evento());
      throw new Error('se revierte después de registrar el evento');
    }),
  ).rejects.toThrow();
  expect(await lineasDelAncla()).toHaveLength(antes.length + 1);

  // Cada evento confirmado figura en el ancla.
  expect(await lineasDelAncla()).toHaveLength((await eventos()).length);
});
