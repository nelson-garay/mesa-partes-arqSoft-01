/**
 * Pool de PostgreSQL y `clienteActual()` (T025).
 * Los repositorios de todos los módulos piden su cliente con `clienteActual(pool)`: si hay una
 * transacción abierta por la UnidadDeTrabajo (ADR-011) devuelve su cliente; si no, el pool.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';

export interface ContextoTransaccion {
  cliente: pg.PoolClient;
  alConfirmar: Array<() => Promise<void>>;
}

/** Transacción vigente de la petición o tarea en curso (la gestiona unidad-de-trabajo.ts). */
export const almacenTransaccion = new AsyncLocalStorage<ContextoTransaccion>();

/** Lo único que un repositorio necesita: ejecutar consultas parametrizadas. */
export type ClienteSql = Pick<pg.PoolClient, 'query'>;

export interface DatosConexion {
  servidor: string;
  puerto: number;
  nombre: string;
  usuario: string;
  clave: string;
  maximo?: number;
}

export function crearPool(datos: DatosConexion): pg.Pool {
  return new pg.Pool({
    host: datos.servidor,
    port: datos.puerto,
    database: datos.nombre,
    user: datos.usuario,
    password: datos.clave,
    max: datos.maximo ?? 20,
    application_name: 'mesa-partes-backend',
  });
}

export function clienteActual(pool: pg.Pool): ClienteSql {
  return almacenTransaccion.getStore()?.cliente ?? pool;
}

export function hayTransaccionAbierta(): boolean {
  return almacenTransaccion.getStore() !== undefined;
}
