/**
 * Aplicación Express (T035).
 * Orden (contracts/api-publica-modulos.md): helmet → pino-http → JSON → contexto de la petición
 * → /api/v1/salud → lo que agregue main.ts (CSRF, rutas públicas, autenticación, módulos)
 * → 404 → manejadorErrores.
 */
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { NoEncontradoError } from '../errores.js';
import { manejadorErrores } from './errores.middleware.js';
import { contextoPeticion } from './sesion.js';

/** Nunca se escriben en el log (Principio IV, FR-005). */
export const RUTAS_REDACTADAS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
  '*.contrasena',
  '*.contrasenaActual',
  '*.contrasenaNueva',
  '*.contrasenaInicial',
  '*.password',
  // 002 (research D5): token de envío, clave de consulta y código de verificación.
  'req.headers["x-token-envio"]',
  'req.headers["idempotency-key"]',
  '*.claveConsulta',
  '*.codigoVerificacion',
  '*.tokenEnvio',
  'err.datos.claveConsulta',
  'err.*.claveConsulta',
];

export interface OpcionesApp {
  logger: Logger;
  /** Registra los middlewares y rutas propios del sistema (lo hace main.ts). */
  configurar: (app: Express) => void;
}

export function crearApp({ logger, configurar }: OpcionesApp): Express {
  const app = express();
  app.disable('x-powered-by');
  // Un solo proxy de confianza (Caddy): req.ip es la IP real del cliente (research D2).
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    pinoHttp({
      logger,
      redact: { paths: RUTAS_REDACTADAS, censor: '[oculto]' },
      // El healthcheck de Docker no llena el log.
      autoLogging: { ignore: (req) => req.url === '/api/v1/salud' },
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(contextoPeticion());

  app.get('/api/v1/salud', (_req, res) => {
    res.json({ estado: 'ok' });
  });

  configurar(app);

  app.use((_req, _res, next) => {
    next(new NoEncontradoError('La ruta solicitada no existe.', 'RUTA_NO_ENCONTRADA'));
  });
  app.use(manejadorErrores(logger));
  return app;
}
