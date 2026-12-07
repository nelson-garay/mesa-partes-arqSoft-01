/**
 * Comando `verificar-documentos` (T103, FR-009, research D2, quickstart §6).
 *
 *   docker compose exec backend npm run verificar-documentos
 *
 * Compara la huella de cada documento recibido con la que se guardó al recibirlo y lista los
 * ALTERADOS, los FALTANTES (hay fila y no hay archivo) y los HUÉRFANOS (hay archivo y no hay fila).
 * Solo informa: nunca borra ni corrige nada. Deja DOCUMENTOS_VERIFICADOS en el historial, con las
 * rutas relativas. La misma verificación corre cada semana (DOCUMENTOS_VERIFICACION_CRON).
 *
 * Código de salida: 0 si todo coincide (los huérfanos solo se avisan); 1 si hay alterados o
 * faltantes, para que un monitor los detecte.
 */
import { pino } from 'pino';
import { construirAplicacion } from '../src/aplicacion.js';
import { cargarConfig } from '../src/shared/config.js';
import { crearPool } from '../src/shared/db/pool.js';

const config = cargarConfig();
const logger = pino({ level: 'warn' });
const pool = crearPool(
  {
    servidor: config.db.servidor,
    puerto: config.db.puerto,
    nombre: config.db.nombre,
    usuario: 'app_mesa_partes',
    clave: config.db.claveApp,
    maximo: 2,
  },
  logger,
);

let codigoSalida = 0;
try {
  const { recepcion } = await construirAplicacion({ config, pool, logger });
  const r = await recepcion.verificarDocumentos();
  const lista = (titulo: string, rutas: string[]) => {
    console.log(`${titulo}: ${rutas.length}`);
    for (const ruta of rutas) console.log(`  ${ruta}`);
  };
  console.log(`Documentos verificados: ${r.verificados}`);
  lista('Alterados (la huella no coincide)', r.alterados);
  lista('Faltantes (hay fila y no hay archivo)', r.faltantes);
  lista('Huérfanos (hay archivo y no hay fila; no se borran)', r.huerfanos);
  if (r.alterados.length > 0 || r.faltantes.length > 0) codigoSalida = 1;
} catch (error) {
  console.error(
    'No se pudo verificar los documentos:',
    error instanceof Error ? error.message : error,
  );
  codigoSalida = 1;
} finally {
  await pool.end();
}
process.exit(codigoSalida);
