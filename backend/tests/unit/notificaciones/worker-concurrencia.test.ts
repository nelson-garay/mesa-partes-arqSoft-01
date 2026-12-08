// Concurrencia del worker de correos (research D7): con un trabajo por sondeo, la capacidad solo
// crece con `localConcurrency`. Se comprueba lo que recibe pg-boss, con un doble.
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { registrarWorkerEnvios } from '../../../src/modules/notificaciones/infrastructure/enviar-correo.worker.js';
import { crearModuloNotificaciones } from '../../../src/modules/notificaciones/notificaciones.module.js';

function pgbossDoble() {
  const workers: Array<{ cola: string; opciones: Record<string, unknown> }> = [];
  const tareas = {
    getQueue: () => Promise.resolve(null),
    createQueue: () => Promise.resolve(),
    work: (cola: string, opciones: Record<string, unknown>) => {
      workers.push({ cola, opciones });
      return Promise.resolve('worker');
    },
  };
  return { tareas: tareas as unknown as PgBoss, workers };
}

const enviar = { ejecutar: () => Promise.reject(new Error('no se usa')) };

test('el worker pide a pg-boss la concurrencia indicada, de a un trabajo y con su sondeo', async () => {
  const { tareas, workers } = pgbossDoble();
  await registrarWorkerEnvios(tareas, 'cola', enviar, { concurrencia: 7 });
  expect(workers).toHaveLength(1);
  expect(workers[0]!.opciones).toMatchObject({
    localConcurrency: 7,
    batchSize: 1,
    pollingIntervalSeconds: 2,
  });
});

test('el módulo Notificaciones entrega su concurrencia al worker', async () => {
  const { tareas, workers } = pgbossDoble();
  const modulo = crearModuloNotificaciones({
    pool: {} as pg.Pool,
    uow: {} as never,
    historial: {} as never,
    logger: {} as never,
    tareas,
    correo: { puerto: 25, seguro: false, remitente: 'a@b.pe' },
    claveCifrado: randomBytes(32),
    concurrencia: 4,
  });
  await modulo.registrarTareas();
  expect(workers[0]!.opciones).toMatchObject({ localConcurrency: 4 });
});
