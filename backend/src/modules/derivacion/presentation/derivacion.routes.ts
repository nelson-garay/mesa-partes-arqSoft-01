/**
 * Rutas /derivacion/* (T074; research D10): para el personal que deriva y recibe. El Administrador
 * del sistema no participa. Se declaran completas para no atrapar otras rutas.
 */
import { Router, type RequestHandler } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { exigirIdempotencyKey } from '../../../shared/http/idempotencia.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { DerivacionController } from './derivacion.controller.js';
import { esquemaDerivar, esquemaParametrosExpediente } from './derivacion.schema.js';

export function crearRutasDerivacion(deps: {
  controlador: DerivacionController;
  requerirRol: RequerirRol;
  /** multer: escribe el archivo en temporal/ y lo deja en res.locals. */
  subida: RequestHandler;
}): Router {
  const c = deps.controlador;
  const personal = deps.requerirRol('OPERADOR_MESA_PARTES', 'USUARIO_AREA', 'DIRECCION_GENERAL');
  const router = Router();

  router.get(
    '/derivacion/expedientes/:expedienteId/preparacion',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.preparacion,
  );
  router.post(
    '/derivacion/expedientes/:expedienteId/derivaciones',
    personal,
    exigirIdempotencyKey,
    validar({ params: esquemaParametrosExpediente, body: esquemaDerivar }),
    c.derivar,
  );
  router.post('/derivacion/adjuntos', personal, deps.subida, c.subirAdjunto);
  return router;
}
