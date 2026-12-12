/**
 * Rutas /respuestas/* (T031; contracts/openapi.yaml): para el personal de un área. Pueden
 * responder el Usuario de área y la Dirección General; el Operador de Mesa de Partes y el
 * Administrador del sistema reciben 403 (registrado como ACCESO_DENEGADO por `requerirRol`).
 * Además del rol, cada acción comprueba el área y el expediente.
 */
import { Router, type RequestHandler } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { exigirIdempotencyKey } from '../../../shared/http/idempotencia.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { RespuestasController } from './respuestas.controller.js';
import {
  esquemaNuevaRespuesta,
  esquemaParametrosDocumento,
  esquemaParametrosExpediente,
} from './respuestas.schema.js';

export function crearRutasRespuestas(deps: {
  controlador: RespuestasController;
  requerirRol: RequerirRol;
  /** multer: escribe el archivo en temporal/ y lo deja en res.locals. */
  subida: RequestHandler;
}): Router {
  const c = deps.controlador;
  const personal = deps.requerirRol('USUARIO_AREA', 'DIRECCION_GENERAL');
  const router = Router();

  router.get(
    '/respuestas/expedientes/:expedienteId/preparacion',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.preparacion,
  );
  router.post('/respuestas/adjuntos', personal, deps.subida, c.subirAdjunto);
  router.post(
    '/respuestas/expedientes/:expedienteId/respuestas',
    personal,
    exigirIdempotencyKey,
    validar({ params: esquemaParametrosExpediente, body: esquemaNuevaRespuesta }),
    c.registrar,
  );
  router.get(
    '/respuestas/expedientes/:expedienteId/respuestas',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.listar,
  );
  router.get(
    '/respuestas/expedientes/:expedienteId/respuestas/:respuestaId/documentos/:documentoId',
    personal,
    validar({ params: esquemaParametrosDocumento }),
    c.descargarDocumento,
  );
  return router;
}
