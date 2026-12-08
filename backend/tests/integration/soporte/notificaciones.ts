// Ayuda para las pruebas de Notificaciones: arma el módulo con pg-boss real contra la base de
// pruebas, y un "interruptor" TCP delante de Mailpit para simular que el servidor de correo se
// cae y vuelve en el MISMO puerto.
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { crearModuloHistorial } from '../../../src/modules/historial/index.js';
import {
  crearModuloNotificaciones,
  type DependenciasNotificaciones,
} from '../../../src/modules/notificaciones/index.js';
import { UnidadDeTrabajoPg } from '../../../src/shared/db/unidad-de-trabajo.js';
import { CLAVE_APP, type BaseDePruebas } from './base-de-datos.js';

export async function iniciarNotificacionesDePruebas(
  base: BaseDePruebas,
  opciones: Partial<Pick<DependenciasNotificaciones, 'correo' | 'reintentos' | 'envioCorreo'>> & {
    nombreCola: string;
  },
) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'notificaciones-'));
  const registros: Array<Record<string, unknown>> = [];
  const logger = pino(
    { level: 'info' },
    { write: (linea: string) => void registros.push(JSON.parse(linea) as Record<string, unknown>) },
  );
  const tareas = new PgBoss({
    host: base.contenedor.getHost(),
    port: base.contenedor.getPort(),
    database: 'mesa_partes',
    user: 'app_mesa_partes',
    password: CLAVE_APP,
    schema: 'pgboss',
    createSchema: false,
  });
  tareas.on('error', () => undefined);
  await tareas.start();
  const uow = new UnidadDeTrabajoPg(base.app, logger);
  const historial = crearModuloHistorial({
    pool: base.app,
    uow,
    rutaAncla: path.join(dir, 'anclas.log'),
    logger,
  });
  const notificaciones = crearModuloNotificaciones({
    pool: base.app,
    uow,
    historial,
    logger,
    tareas,
    correo: opciones.correo ?? {
      servidor: '127.0.0.1',
      puerto: 1,
      seguro: false,
      remitente: 'mesa-partes@pruebas.local',
    },
    claveCifrado: randomBytes(32),
    reintentos: opciones.reintentos ?? { limite: 3, esperaSegundos: 1, esperaMaximaSegundos: 2 },
    nombreCola: opciones.nombreCola,
    sondeoSegundos: 0.5,
    ...(opciones.envioCorreo ? { envioCorreo: opciones.envioCorreo } : {}),
  });
  await notificaciones.registrarTareas();
  return {
    notificaciones,
    uow,
    registros,
    tareas,
    async cerrar() {
      await tareas.stop({ graceful: false, close: true, timeout: 5_000 });
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/** Espera hasta que `condicion` devuelva algo verdadero (sondeo cada 200 ms). */
export async function esperarA<T>(
  condicion: () => Promise<T | null | undefined | false>,
  limiteMs = 20_000,
): Promise<T> {
  const fin = Date.now() + limiteMs;
  while (Date.now() < fin) {
    const valor = await condicion();
    if (valor) return valor;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`La condición no se cumplió en ${limiteMs} ms`);
}

/** Proxy TCP local que se puede "apagar" (ECONNREFUSED) y "encender" en el mismo puerto. */
export async function interruptorTcp(destino: { servidor: string; puerto: number }) {
  const sockets = new Set<net.Socket>();
  let servidor: net.Server | null = null;
  let puerto = 0;
  const encender = () =>
    new Promise<void>((resolver) => {
      servidor = net.createServer((cliente) => {
        const remoto = net.connect(destino.puerto, destino.servidor);
        sockets.add(cliente).add(remoto);
        cliente.pipe(remoto).pipe(cliente);
        const cerrar = () => {
          cliente.destroy();
          remoto.destroy();
        };
        cliente.on('error', cerrar).on('close', cerrar);
        remoto.on('error', cerrar).on('close', cerrar);
      });
      servidor.listen(puerto, '127.0.0.1', () => {
        puerto = (servidor!.address() as net.AddressInfo).port;
        resolver();
      });
    });
  const apagar = () =>
    new Promise<void>((resolver) => {
      for (const s of sockets) s.destroy();
      sockets.clear();
      if (!servidor) return resolver();
      servidor.close(() => resolver());
      servidor = null;
    });
  await encender();
  return {
    get puerto() {
      return puerto;
    },
    encender,
    apagar,
  };
}
