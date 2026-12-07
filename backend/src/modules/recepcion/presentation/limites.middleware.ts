/**
 * Límites del formulario público (T075; FR-022, research D8) con `express-rate-limit`, en la
 * memoria del único proceso. Las VENTANAS son fijas (1 hora; 15 minutos para confirmar): lo
 * configurable es el máximo (RATE_LIMIT_PUBLICO_*). La IP es la que Caddy pone (`trust proxy` = 1),
 * así que un X-Forwarded-For falsificado por el cliente no sirve para esquivarlos. Los límites por
 * IP son holgados (CGNAT: muchas personas comparten IP); la barrera real es por correo y por token.
 * Al superarlos: 429 en español con la hora de reintento.
 */
import type { Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { responderProblema } from '../../../shared/http/errores.middleware.js';
import { mensajeReintento } from '../../../shared/mensaje-reintento.js';
import type { ConfigRecepcion } from '../../../shared/config.js';

const HORA = 60 * 60_000;
const QUINCE_MINUTOS = 15 * 60_000;

export interface LimitadoresPublicos {
  codigosIp: RequestHandler;
  confirmacionesIp: RequestHandler;
  adjuntosIp: RequestHandler;
  /** Después de validar el token: cuenta por token, no por IP. */
  adjuntosToken: RequestHandler;
  enviosIp: RequestHandler;
  cargoIp: RequestHandler;
}

export function crearLimitadoresPublicos(l: ConfigRecepcion['limites']): LimitadoresPublicos {
  const crear = (
    limite: number,
    ventanaMs: number,
    mensaje: string,
    clave?: (req: Request) => string,
  ): RequestHandler =>
    rateLimit({
      windowMs: ventanaMs,
      limit: limite,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      ...(clave ? { keyGenerator: (req: Request) => clave(req) } : {}),
      handler: (req, res) => {
        const info = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit;
        const reintentarEn = info?.resetTime ?? new Date(Date.now() + ventanaMs);
        res.setHeader(
          'Retry-After',
          String(Math.max(1, Math.ceil((reintentarEn.getTime() - Date.now()) / 1000))),
        );
        responderProblema(
          res,
          429,
          'DEMASIADAS_PETICIONES',
          mensajeReintento(mensaje, reintentarEn),
          { reintentarEn: reintentarEn.toISOString() },
        );
      },
    });

  return {
    codigosIp: crear(l.codigosIp, HORA, 'Se pidieron demasiados códigos desde este equipo.'),
    confirmacionesIp: crear(
      l.confirmacionesIp,
      QUINCE_MINUTOS,
      'Se probaron demasiados códigos desde este equipo.',
    ),
    adjuntosIp: crear(l.adjuntosIp, HORA, 'Se subieron demasiados archivos desde este equipo.'),
    adjuntosToken: crear(
      l.adjuntosToken,
      HORA,
      'Se subieron demasiados archivos con esta verificación.',
      (req) => String(req.headers['x-token-envio'] ?? ''),
    ),
    enviosIp: crear(l.enviosIp, HORA, 'Se enviaron demasiados trámites desde este equipo.'),
    cargoIp: crear(l.cargoIp, HORA, 'Se pidieron demasiados cargos desde este equipo.'),
  };
}
