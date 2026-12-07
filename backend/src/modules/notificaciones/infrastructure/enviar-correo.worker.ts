/**
 * Worker de `notificaciones.enviar-correo` (T046, research D7). Corre en el proceso de la API.
 * Con `includeMetadata` sabe en qué intento está: el último es retryCount = retryLimit. Lanza un
 * error SOLO cuando corresponde reintentar, para que pg-boss aplique su espera creciente.
 */
import type { PgBoss } from 'pg-boss';
import type { EnviarCorreoUseCase } from '../application/enviar-correo.use-case.js';
import type { DatosTrabajoEnvio } from './pgboss-cola-envios.js';

export async function registrarWorkerEnvios(
  tareas: PgBoss,
  cola: string,
  enviar: Pick<EnviarCorreoUseCase, 'ejecutar'>,
  opciones: { sondeoSegundos?: number; concurrencia?: number } = {},
): Promise<void> {
  const opcionesWorker = {
    batchSize: 1,
    // Trabajadores en paralelo (NOTIFICACIONES_CONCURRENCIA): cada uno atiende a lo sumo un correo
    // por sondeo, así que la capacidad solo crece con ellos (research D7).
    localConcurrency: opciones.concurrencia ?? 1,
    pollingIntervalSeconds: opciones.sondeoSegundos ?? 2,
    includeMetadata: true,
  } as const;
  await tareas.work<DatosTrabajoEnvio, void, typeof opcionesWorker>(
    cola,
    opcionesWorker,
    async ([trabajo]) => {
      if (!trabajo) return;
      const resultado = await enviar.ejecutar(trabajo.data.envioId, {
        intento: trabajo.retryCount + 1,
        ultimoIntento: trabajo.retryCount >= trabajo.retryLimit,
      });
      if (resultado.resultado === 'REINTENTAR') {
        throw new Error(`Envío ${trabajo.data.envioId}: se reintentará (${resultado.causa})`);
      }
    },
  );
}
