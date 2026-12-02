// Ayuda para las pruebas de integración: levanta PostgreSQL 18 real con Testcontainers,
// crea los roles con el MISMO script que usa Docker Compose (postgres/initdb/01-roles.sh)
// y, si se pide, aplica las migraciones con el rol `migrador`.
import path from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import { aplicarMigraciones } from '../../../src/shared/db/migraciones.js';

export const CLAVE_MIGRADOR = 'clave-migrador-de-pruebas';
export const CLAVE_APP = 'clave-app-de-pruebas';
const BASE = 'mesa_partes';

export interface BaseDePruebas {
  contenedor: StartedPostgreSqlContainer;
  /** Superusuario `postgres`: solo para preparar o inspeccionar datos en las pruebas. */
  superusuario: pg.Pool;
  /** Rol de la aplicación (`app_mesa_partes`), el mismo que usa la API. */
  app: pg.Pool;
  cerrar(): Promise<void>;
}

function crearPool(contenedor: StartedPostgreSqlContainer, user: string, password: string) {
  return new pg.Pool({
    host: contenedor.getHost(),
    port: contenedor.getPort(),
    database: BASE,
    user,
    password,
    max: 30,
  });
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

  const superusuario = crearPool(contenedor, 'postgres', 'postgres');
  const app = crearPool(contenedor, 'app_mesa_partes', CLAVE_APP);

  const base: BaseDePruebas = {
    contenedor,
    superusuario,
    app,
    async cerrar() {
      await Promise.allSettled([superusuario.end(), app.end()]);
      await contenedor.stop();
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
