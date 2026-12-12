/**
 * Rutas /derivacion/* (T074; research D10): para el personal que deriva y recibe. El Administrador
 * del sistema no participa. Se declaran completas para no atrapar otras rutas.
 */
import { Router, type RequestHandler } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { exigirIdempotencyKey } from '../../../shared/http/idempotencia.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { DerivacionController } from './derivacion.controller.js';
import {
  esquemaArchivar,
  esquemaFiltrosArchivados,
  esquemaDerivar,
  esquemaDevolver,
  esquemaFiltrosBandejaArea,
  esquemaFiltrosEnviados,
  esquemaParametrosDerivacion,
  esquemaParametrosDocumento,
  esquemaParametrosExpediente,
  esquemaParametrosOperacion,
} from './derivacion.schema.js';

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

  // Historia 2 (T102): bandeja del área y recepción.
  router.get(
    '/derivacion/bandeja',
    personal,
    validar({ query: esquemaFiltrosBandejaArea }),
    c.bandeja,
  );
  // Historia 3 (T124): lo que derivó el área y el recorrido del expediente.
  router.get(
    '/derivacion/enviados',
    personal,
    validar({ query: esquemaFiltrosEnviados }),
    c.enviados,
  );
  router.get(
    '/derivacion/derivaciones/:derivacionId',
    personal,
    validar({ params: esquemaParametrosDerivacion }),
    c.verDerivacion,
  );
  router.post(
    '/derivacion/derivaciones/:derivacionId/recepcion',
    personal,
    validar({ params: esquemaParametrosDerivacion }),
    c.confirmarRecepcion,
  );
  // Historia 4 (T143): devolver con motivo.
  router.post(
    '/derivacion/derivaciones/:derivacionId/devolucion',
    personal,
    exigirIdempotencyKey,
    validar({ params: esquemaParametrosDerivacion, body: esquemaDevolver }),
    c.devolver,
  );
  router.get(
    '/derivacion/expedientes/:expedienteId/recorrido',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.recorrido,
  );
  router.get(
    '/derivacion/expedientes/:expedienteId',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.expediente,
  );
  router.get(
    '/derivacion/expedientes/:expedienteId/documentos/:documentoId',
    personal,
    validar({ params: esquemaParametrosDocumento }),
    c.descargarDocumento,
  );
  router.get(
    '/derivacion/operaciones/:operacionId/documento',
    personal,
    validar({ params: esquemaParametrosOperacion }),
    c.descargarDocumentoDerivacion,
  );
  // 005 · Archivo (T093): preparar, archivar (con Idempotency-Key) y la vista de archivados.
  router.get(
    '/derivacion/expedientes/:expedienteId/archivo/preparacion',
    personal,
    validar({ params: esquemaParametrosExpediente }),
    c.prepararArchivo,
  );
  router.post(
    '/derivacion/expedientes/:expedienteId/archivo',
    personal,
    exigirIdempotencyKey,
    validar({ params: esquemaParametrosExpediente, body: esquemaArchivar }),
    c.archivar,
  );
  router.get(
    '/derivacion/archivados',
    personal,
    validar({ query: esquemaFiltrosArchivados }),
    c.archivados,
  );
  return router;
}
