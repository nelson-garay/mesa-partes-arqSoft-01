/**
 * `proteccionCsrf` (T037, research D2). Además de SameSite=Strict, toda petición que modifica
 * datos (POST, PUT, PATCH, DELETE) debe llevar `X-Requested-With: mesa-partes` y un `Origin`
 * igual a ORIGEN_PERMITIDO; si no, 403. Se registra una sola vez, de forma global (T043).
 */
import type { RequestHandler } from 'express';
import { AccesoDenegadoError } from '../errores.js';

const METODOS_QUE_MODIFICAN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const VALOR_X_REQUESTED_WITH = 'mesa-partes';

export function proteccionCsrf(origenPermitido: string): RequestHandler {
  const origen = origenPermitido.replace(/\/+$/, '');
  return (req, _res, next) => {
    if (!METODOS_QUE_MODIFICAN.has(req.method)) {
      next();
      return;
    }
    const conCabecera = req.get('X-Requested-With') === VALOR_X_REQUESTED_WITH;
    const mismoOrigen = req.get('Origin') === origen;
    if (conCabecera && mismoOrigen) {
      next();
      return;
    }
    next(
      new AccesoDenegadoError(
        'La petición no proviene de la aplicación del sistema.',
        'CSRF_RECHAZADO',
      ),
    );
  };
}
