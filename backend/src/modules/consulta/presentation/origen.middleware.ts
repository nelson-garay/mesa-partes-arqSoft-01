/**
 * Origen de la consulta (T065; research D3): usa SOLO `req.ip`, con `trust proxy` = 1 y Caddy como
 * único proxy. Nunca lee `X-Forwarded-For` a mano: la primera dirección la controla el cliente. Si
 * algún día hay otro proxy delante de Caddy, `trust proxy` y `trusted_proxies` deben cambiar juntos.
 */
import type { RequestHandler } from 'express';
import { normalizarOrigen } from '../domain/origen.js';

export const origenDeLaConsulta: RequestHandler = (req, res, next) => {
  res.locals.origenConsulta = normalizarOrigen(req.ip);
  next();
};
