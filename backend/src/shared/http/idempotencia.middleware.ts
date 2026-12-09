/** Idempotency-Key obligatoria y con forma de UUID (002 research D8; 003 research D2). */
import type { RequestHandler } from 'express';
import { DatosInvalidosError, FaltaIdempotencyKeyError } from '../errores.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Deja la clave, en minúsculas, en `res.locals.claveIdempotencia`. */
export const exigirIdempotencyKey: RequestHandler = (req, res, next) => {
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
