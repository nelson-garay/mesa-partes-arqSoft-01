// Ayuda para las pruebas de integración: levanta PostgreSQL 18 real con Testcontainers,
// crea los roles con el MISMO script que usa Docker Compose (postgres/initdb/01-roles.sh)
// y, si se pide, aplica las migraciones con el rol `migrador`.
//
// Cierre ordenado: `pool.end()` de pg-pool resuelve en cuanto PIDE cerrar cada conexión, sin
// esperar a que el socket se cierre. Si justo después se detiene el contenedor, PostgreSQL envía
// 57P01 ("terminating connection due to administrator command") a las conexiones que siguen
// abiertas y el error aparece en la prueba que esté corriendo en ese momento (incluso la de otro
// archivo). Por eso `cerrarPool` espera a que cada conexión termine de verdad, y `cerrar()`
// cierra todos los pools antes de detener la base.
import path from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type pg from 'pg';
import { aplicarMigraciones } from '../../../src/shared/db/migraciones.js';
import {
  crearPool as crearPoolDeLaApi,
  type RegistroDeErrores,
} from '../../../src/shared/db/pool.js';

export const CLAVE_MIGRADOR = 'clave-migrador-de-pruebas';
export const CLAVE_APP = 'clave-app-de-pruebas';
const BASE = 'mesa_partes';

export interface BaseDePruebas {
  contenedor: StartedPostgreSqlContainer;
  /** Superusuario `postgres`: solo para preparar o inspeccionar datos en las pruebas. */
  superusuario: pg.Pool;
  /** Rol de la aplicación (`app_mesa_partes`), el mismo que usa la API. */
  app: pg.Pool;
  /** Errores de conexiones inactivas que registraron los pools (deberían ser ninguno). */
  erroresDeConexion: unknown[];
  /** Cierra los pools (esperando a cada conexión) y luego detiene el contenedor. */
  cerrar(): Promise<void>;
}

/**
 * Cierra el pool y espera a que cada una de sus conexiones se haya cerrado de verdad (pg-pool
 * emite 'remove' cuando el socket de la conexión terminó).
 */
export async function cerrarPool(pool: pg.Pool): Promise<void> {
  if (pool.ended || pool.ending) return;
  const abiertas = pool.totalCount;
  let cerradas = 0;
  const todasCerradas = new Promise<void>((resolver) => {
    if (abiertas === 0) resolver();
    pool.on('remove', () => {
      cerradas += 1;
      if (cerradas >= abiertas) resolver();
    });
  });
  await pool.end();
  await todasCerradas;
}

export async function iniciarBaseDePruebas(opciones: { migrar?: boolean } = {}) {
  const contenedor = await new PostgreSqlContainer('postgres:18')
    .withDatabase(BASE)
    .withUsername('postgres')
    .withPassword('postgres')
    .withEnvironment({
      TZ: 'America/Lima',
      DB_MIGRADOR_PASSWORD: CLAVE_MIGRADOR,
      DB_APP_PASSWORD: CLAVE_APP,
    })
    .withCopyFilesToContainer([
      {
        source: path.resolve(process.cwd(), '../postgres/initdb/01-roles.sh'),
        target: '/docker-entrypoint-initdb.d/01-roles.sh',
      },
    ])
    .start();

  if (opciones.migrar ?? true) {
    await aplicarMigraciones({
      host: contenedor.getHost(),
      port: contenedor.getPort(),
      database: BASE,
      password: CLAVE_MIGRADOR,
      log: () => undefined,
    });
  }

  // Los mismos pools que la API (con su manejador de 'error'); los errores se guardan para que
  // `cerrar()` falle si alguna prueba dejó que se cortara una conexión sin esperarlo.
  const erroresDeConexion: unknown[] = [];
  const registro: RegistroDeErrores = { error: ({ err }) => erroresDeConexion.push(err) };
  const crearPool = (usuario: string, clave: string) =>
    crearPoolDeLaApi(
      {
        servidor: contenedor.getHost(),
        puerto: contenedor.getPort(),
        nombre: BASE,
        usuario,
        clave,
        maximo: 30,
        aplicacion: `pruebas-${usuario}`,
      },
      registro,
    );
  const superusuario = crearPool('postgres', 'postgres');
  const app = crearPool('app_mesa_partes', CLAVE_APP);

  const base: BaseDePruebas = {
    contenedor,
    superusuario,
    app,
    erroresDeConexion,
    async cerrar() {
      await Promise.all([cerrarPool(superusuario), cerrarPool(app)]);
      await contenedor.stop();
      if (erroresDeConexion.length > 0) {
        throw new Error(
          `Se cortaron ${erroresDeConexion.length} conexiones inactivas durante las pruebas`,
          { cause: erroresDeConexion[0] },
        );
      }
    },
  };
  return base;
}

/** Ejecuta `fn` y devuelve el código SQLSTATE del error que lanza (o falla si no lanza). */
export async function codigoDeError(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return (error as { code?: string }).code ?? 'SIN_CODIGO';
  }
  throw new Error('Se esperaba un error de PostgreSQL y la operación terminó bien');
}
