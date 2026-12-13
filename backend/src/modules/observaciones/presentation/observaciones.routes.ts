/**
 * Rutas /observaciones/* (contracts/openapi.yaml): para el personal de un área. Pueden observar el
 * Usuario de área y la Dirección General; el Operador de Mesa de Partes y el Administrador del sistema
 * reciben 403 (registrado como ACCESO_DENEGADO por `requerirRol`; FR-003). Además del rol, cada acción
 * comprueba el área y el expediente (ADR-015, ADR-027).
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { exigirIdempotencyKey } from '../../../shared/http/idempotencia.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { ObservacionesController } from './observaciones.controller.js';
import {
  esquemaNuevaObservacion,
  esquemaParametrosDocumentoSubsanacion,
  esquemaParametrosExpediente,
} from './observaciones.schema.js';

export function crearRutasObservaciones(deps: {
  controlador: ObservacionesController;
  requerirRol: RequerirRol;
}): Router {
  const c = deps.controlador;
  const personal = deps.requerirRol('USUARIO_AREA', 'DIRECCION_GENERAL');
  const router = Router();

  router.get(
    '/observaciones/expedientes/:expedienteId/preparacion',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.preparacion,
  );
  router.post(
    '/observaciones/expedientes/:expedienteId/observaciones',
    personal,
    exigirIdempotencyKey,
    validar({ params: esquemaParametrosExpediente, body: esquemaNuevaObservacion }),
    c.registrar,
  );
  router.get(
    '/observaciones/expedientes/:expedienteId/observaciones',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.listar,
  );
  router.get(
    '/observaciones/expedientes/:expedienteId/subsanaciones/:subsanacionId/documentos/:documentoId',
    personal,
    validar({ params: esquemaParametrosDocumentoSubsanacion }),
    c.descargar,
  );
  return router;
}
