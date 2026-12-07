/**
 * Rutas /recepcion/* del personal (T089, T104; contracts/openapi.yaml › Recepción). Se montan
 * DESPUÉS de la autenticación y del cambio obligatorio de contraseña (research D12); cada una
 * exige el rol Operador de Mesa de Partes. Se declaran completas para no atrapar otras rutas.
 */
import { Router, type RequestHandler } from 'express';
import { DatosInvalidosError, FaltaIdempotencyKeyError } from '../../../shared/errores.js';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { RecepcionController } from './recepcion.controller.js';
import {
  esquemaCargoConClavePersonal,
  esquemaFiltrosBandeja,
  esquemaParametrosDocumento,
  esquemaParametrosEnvio,
  esquemaParametrosId,
  esquemaRegistroPresencial,
} from './recepcion.schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Idempotency-Key obligatoria y con forma de UUID (research D8). */
const exigirIdempotencyKey: RequestHandler = (req, res, next) => {
  const clave = req.headers['idempotency-key'];
  if (typeof clave !== 'string' || clave.trim() === '') {
    next(new FaltaIdempotencyKeyError());
    return;
  }
  if (!UUID.test(clave.trim())) {
    next(new DatosInvalidosError('Idempotency-Key', 'La clave del formulario debe ser un UUID.'));
    return;
  }
  res.locals.claveIdempotencia = clave.trim().toLowerCase();
  next();
};

export function crearRutasRecepcion(deps: {
  controlador: RecepcionController;
  requerirRol: RequerirRol;
  /** multer: escribe el archivo en temporal/ y lo deja en res.locals. */
  subida: RequestHandler;
}): Router {
  const c = deps.controlador;
  const operador = deps.requerirRol('OPERADOR_MESA_PARTES');
  const router = Router();

  router.post('/recepcion/adjuntos', operador, deps.subida, c.subirAdjunto);
  router.post(
    '/recepcion/expedientes',
    operador,
    exigirIdempotencyKey,
    validar({ body: esquemaRegistroPresencial }),
    c.registrarPresencial,
  );
  router.get(
    '/recepcion/expedientes',
    operador,
    validar({ query: esquemaFiltrosBandeja }),
    c.bandeja,
  );
  router.get(
    '/recepcion/expedientes/:id',
    operador,
    validar({ params: esquemaParametrosId }),
    c.detalle,
  );
  router.get(
    '/recepcion/expedientes/:id/documentos/:documentoId',
    operador,
    validar({ params: esquemaParametrosDocumento }),
    c.descargarDocumento,
  );
  router.post(
    '/recepcion/expedientes/:id/revision',
    operador,
    validar({ params: esquemaParametrosId }),
    c.marcarRevisado,
  );
  router.post(
    '/recepcion/expedientes/:id/notificaciones/:envioId/reenvio',
    operador,
    validar({ params: esquemaParametrosEnvio }),
    c.reenviar,
  );
  router.get(
    '/recepcion/expedientes/:id/cargo',
    operador,
    validar({ params: esquemaParametrosId }),
    c.reimprimirCargo,
  );
  router.post(
    '/recepcion/expedientes/:id/cargo',
    operador,
    validar({ params: esquemaParametrosId, body: esquemaCargoConClavePersonal }),
    c.cargoConClave,
  );
  return router;
}
