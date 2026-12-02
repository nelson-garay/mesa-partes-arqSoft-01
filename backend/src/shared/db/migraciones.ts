/**
 * Aplica las migraciones SQL de `migrations/` con el rol `migrador` (research D4).
 * Lo usan `scripts/migrar.ts` (arranque del contenedor) y las pruebas de integración.
 */
import path from 'node:path';
import { runner } from 'node-pg-migrate';

export interface OpcionesMigracion {
  host: string;
  port: number;
  database: string;
  password: string;
  /** Carpeta de las migraciones; por defecto `migrations/` del directorio de trabajo. */
  directorio?: string;
  log?: (mensaje: string) => void;
}

export async function aplicarMigraciones(opciones: OpcionesMigracion): Promise<number> {
  const aplicadas = await runner({
    databaseUrl: {
      host: opciones.host,
      port: opciones.port,
      database: opciones.database,
      user: 'migrador',
      password: opciones.password,
    },
    dir: opciones.directorio ?? path.resolve('migrations'),
    direction: 'up',
    // Tabla de control en su propio esquema: el rol migrador no tiene CREATE en `public`.
    migrationsSchema: 'migraciones',
    createMigrationsSchema: true,
    migrationsTable: 'historial_migraciones',
    checkOrder: true,
    ...(opciones.log ? { log: opciones.log } : {}),
  });
  return aplicadas.length;
}
