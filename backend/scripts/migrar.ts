/**
 * Aplica las migraciones pendientes con el rol `migrador` (research D4). Lo ejecuta el
 * contenedor del backend al arrancar, antes de iniciar la API (T009), y también a mano con
 * `npm run migrar` (compilado) o `npm run migrar:dev` (TypeScript).
 */
import { aplicarMigraciones } from '../src/shared/db/migraciones.js';

const clave = process.env.DB_MIGRADOR_PASSWORD;
if (clave === undefined || clave === '') {
  console.error('Falta la variable de entorno DB_MIGRADOR_PASSWORD');
  process.exit(1);
}

try {
  const aplicadas = await aplicarMigraciones({
    host: process.env.DB_SERVIDOR || 'postgres',
    port: Number(process.env.DB_PUERTO || 5432),
    database: process.env.DB_NOMBRE || 'mesa_partes',
    password: clave,
    log: (mensaje) => console.log(mensaje),
  });
  console.log(`Migraciones aplicadas: ${aplicadas}`);
} catch (error) {
  console.error('No se pudieron aplicar las migraciones:', error);
  process.exit(1);
}
