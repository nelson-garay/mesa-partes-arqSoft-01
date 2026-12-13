/**
 * Rutas públicas de la consulta (T065; ADR-004, ADR-016): `/publico/seguimiento*`, sin sesión, con
 * código y clave en el CUERPO (nunca en la URL: FR-018). Se montan ANTES de la autenticación y cada
 * ruta se declara completa para que el router, montado en /api/v1, no atrape las demás.
 */
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { exigirIdempotencyKey } from '../../../shared/http/idempotencia.middleware.js';
import { SubsanacionNoAutenticadaError } from '../application/subsanar.use-case.js';
import type { ConsultaController } from './consulta.controller.js';
import { cabecerasDeConsulta, responderNoAutenticado } from './consulta.controller.js';
import { origenDeLaConsulta } from './origen.middleware.js';

export function crearRutasConsulta(
  controlador: ConsultaController,
  /** 004 (ADR-025): la subida de varios archivos, con su gancho de autenticación. Sin ella, no hay ruta. */
  subidaSubsanacion?: RequestHandler,
): Router {
  const router = Router();
  router.post(
    '/publico/seguimiento',
    cabecerasDeConsulta,
    origenDeLaConsulta,
    controlador.consultar,
  );
  router.post(
    '/publico/seguimiento/documentos/:documentoId',
    cabecerasDeConsulta,
    origenDeLaConsulta,
    controlador.descargar,
  );
  if (subidaSubsanacion) {
    // Orden: cabeceras → origen → Idempotency-Key → multipart (autentica antes del primer archivo).
    router.post(
      '/publico/seguimiento/subsanacion',
      cabecerasDeConsulta,
      origenDeLaConsulta,
      exigirIdempotencyKey,
      (req, res, next) => {
        subidaSubsanacion(req, res, (error?: unknown) => {
          if (error instanceof SubsanacionNoAutenticadaError) {
            responderNoAutenticado(res, error.motivo);
            return;
          }
          next(error);
        });
      },
      controlador.subsanar,
    );
  }
  return router;
}
