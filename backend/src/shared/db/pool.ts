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
  /** `application_name` de las conexiones (se ve en pg_stat_activity). */
  aplicacion?: string;
}

/** Lo que crearPool necesita del log (un Logger de pino lo cumple). */
export interface RegistroDeErrores {
  error(datos: { err: unknown }, mensaje: string): void;
}

/**
 * Crea el pool y le registra un manejador de 'error'. Si PostgreSQL corta una conexión que está
 * inactiva en el pool (reinicio del servidor, pg_terminate_backend, corte de red), pg-pool emite
 * 'error' en el pool; sin manejador, Node lo convierte en una excepción no capturada y el proceso
 * se cae. Con él, el error queda en el log, el pool descarta esa conexión y la siguiente consulta
 * abre otra (lo que recomienda la documentación de node-postgres).
 */
export function crearPool(datos: DatosConexion, logger: RegistroDeErrores): pg.Pool {
  const pool = new pg.Pool({
    host: datos.servidor,
    port: datos.puerto,
    database: datos.nombre,
    user: datos.usuario,
    password: datos.clave,
    max: datos.maximo ?? 20,
    application_name: datos.aplicacion ?? 'mesa-partes-backend',
  });
  pool.on('error', (error) => {
    logger.error(
      { err: error },
      'PostgreSQL cortó una conexión inactiva del pool; se descarta y la próxima consulta abrirá otra',
    );
  });
  return pool;
}

export function clienteActual(pool: pg.Pool): ClienteSql {
  return almacenTransaccion.getStore()?.cliente ?? pool;
}

export function hayTransaccionAbierta(): boolean {
  return almacenTransaccion.getStore() !== undefined;
}
