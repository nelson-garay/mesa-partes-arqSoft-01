// T017 — El actor ADMINISTRADO se registra sin actor_id, y la cadena de huellas con eventos de
// 001 y de 002 mezclados sigue verificando (FR-028, research D11).
import { pino } from 'pino';
import { crearModuloHistorial } from '../../../src/modules/historial/index.js';
import { HASH_INICIAL, calcularHuella } from '../../../src/modules/historial/domain/huella.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { iniciarBaseDePruebas, type BaseDePruebas } from '../soporte/base-de-datos.js';
import { aContenido, eventos } from '../soporte/historial.js';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

let base: BaseDePruebas;
let dir: string;

beforeAll(async () => {
  base = await iniciarBaseDePruebas();
  dir = await mkdtemp(path.join(os.tmpdir(), 'actor-administrado-'));
});
afterAll(async () => {
  await base.cerrar();
  await rm(dir, { recursive: true, force: true });
});

test('ADMINISTRADO sin actor_id y la cadena sigue íntegra con eventos de 001 y 002', async () => {
  const logger = pino({ level: 'silent' });
  const uow = new UnidadDeTrabajoPg(base.app, logger);
  const historial = crearModuloHistorial({
    pool: base.app,
    uow,
    rutaAncla: path.join(dir, 'anclas.log'),
    logger,
  });
  const registrar = (evento: Parameters<typeof historial.registrarEvento>[0]) =>
    uow.ejecutar(() => historial.registrarEvento(evento));

  await registrar({
    actor: { tipo: 'SISTEMA' },
    accion: 'AREA_CREADA',
    entidad: { tipo: 'AREA', etiqueta: 'Mesa de Partes' },
    detalle: {},
  });
  await registrar({
    actor: { tipo: 'ANONIMO', nombreUsuario: 'a***@ejemplo.pe' },
    accion: 'VERIFICACION_CORREO_SOLICITADA',
    entidad: { tipo: 'VERIFICACION_CORREO', id: '0193a5c2-0000-7000-8000-000000000002' },
    detalle: {},
  });
  await registrar({
    actor: { tipo: 'ADMINISTRADO', nombreUsuario: 'DNI 12345678' },
    accion: 'EXPEDIENTE_REGISTRADO',
    entidad: {
      tipo: 'EXPEDIENTE',
      id: '0193a5c2-0000-7000-8000-000000000003',
      etiqueta: 'EXP-2026-000001',
    },
    detalle: { canal: 'VIRTUAL' },
  });

  const filas = await eventos(base.superusuario);
  const delAdministrado = filas.find((f) => f.actor_tipo === 'ADMINISTRADO');
  expect(delAdministrado).toMatchObject({ actor_id: null, actor_nombre_usuario: 'DNI 12345678' });

  let anterior = HASH_INICIAL;
  for (const fila of filas) {
    expect(fila.hash_anterior.equals(anterior)).toBe(true);
    expect(calcularHuella(anterior, aContenido(fila)).equals(fila.hash)).toBe(true);
    anterior = fila.hash;
  }
});
