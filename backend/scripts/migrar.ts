/**
 * Aplica las migraciones pendientes de `migrations/` con el rol `migrador` (research D4).
 * Lo ejecuta el contenedor del backend al arrancar, antes de iniciar la API (T009), y también
 * puede ejecutarse a mano con `npm run migrar`.
 *
 * Lee las variables de entorno directamente; cuando exista `src/shared/config.ts` (T022) podrá
 * usar esa validación común.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

function requerida(nombre: string): string {
  const valor = process.env[nombre];
  if (valor === undefined || valor === '') {
    throw new Error(`Falta la variable de entorno ${nombre}`);
  }
  return valor;
}

// Funciona tanto desde scripts/ (tsx) como desde dist/scripts/ (compilado).
const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz =
  path.basename(path.dirname(aqui)) === 'dist'
    ? path.resolve(aqui, '../..')
    : path.resolve(aqui, '..');

const migraciones = await runner({
  databaseUrl: {
    host: process.env.DB_SERVIDOR ?? 'postgres',
    port: Number(process.env.DB_PUERTO ?? 5432),
    database: process.env.DB_NOMBRE ?? 'mesa_partes',
    user: 'migrador',
    password: requerida('DB_MIGRADOR_PASSWORD'),
  },
  dir: path.join(raiz, 'migrations'),
  direction: 'up',
  // Tabla de control en su propio esquema: el rol migrador no tiene CREATE en `public`.
  migrationsSchema: 'migraciones',
  createMigrationsSchema: true,
  migrationsTable: 'historial_migraciones',
  checkOrder: true,
  log: (mensaje) => console.log(mensaje),
});

console.log(`Migraciones aplicadas: ${migraciones.length}`);
