/**
 * Rutas /publico/* (T076; research D8, D12). Se montan ANTES de la autenticación: no leen la
 * sesión, y la autorización es el token de envío (X-Token-Envio). Cada ruta se declara completa
 * (`/publico/...`) para que el router, montado en /api/v1, no atrape las demás rutas.
 */
import { Router, type RequestHandler } from 'express';
import { DatosInvalidosError, FaltaIdempotencyKeyError } from '../../../shared/errores.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { ValidarTokenEnvio } from '../application/validar-token-envio.js';
import type { PublicoController } from './publico.controller.js';
import {
  esquemaCargoConClave,
  esquemaConfirmacion,
  esquemaParametrosId,
  esquemaPresentacionVirtual,
  esquemaSolicitarCodigo,
} from './publico.schema.js';
import type { LimitadoresPublicos } from './limites.middleware.js';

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

export function crearRutasPublicas(deps: {
  controlador: PublicoController;
  limites: LimitadoresPublicos;
  token: ValidarTokenEnvio;
  /** multer: escribe el archivo en temporal/ y lo deja en res.locals. */
  subida: RequestHandler;
}): Router {
  const { controlador: c, limites: l } = deps;

  /** Autentica con el token ANTES de leer el cuerpo (archivo o JSON). */
  const autenticarToken =
    (opciones: { permitirUsado: boolean }): RequestHandler =>
    async (req, res, next) => {
      try {
        const { tokenHash } = await deps.token.ejecutar(
          req.headers['x-token-envio'] as string | undefined,
          opciones,
        );
        res.locals.tokenHash = tokenHash;
        next();
      } catch (error) {
        next(error);
      }
    };

  const router = Router();
  router.get('/publico/aviso-datos', c.aviso);
  router.get('/publico/tipos-tramite', c.tiposTramite);
  router.post(
    '/publico/verificaciones-correo',
    l.codigosIp,
    validar({ body: esquemaSolicitarCodigo }),
    c.solicitarCodigo,
  );
  router.post(
    '/publico/verificaciones-correo/:id/confirmacion',
    l.confirmacionesIp,
    validar({ params: esquemaParametrosId, body: esquemaConfirmacion }),
    c.confirmarCodigo,
  );
  router.post(
    '/publico/adjuntos',
    l.adjuntosIp,
    autenticarToken({ permitirUsado: false }),
    l.adjuntosToken,
    deps.subida,
    c.subirAdjunto,
  );
  router.post(
    '/publico/expedientes',
    l.enviosIp,
    autenticarToken({ permitirUsado: true }),
    exigirIdempotencyKey,
    validar({ body: esquemaPresentacionVirtual }),
    c.presentar,
  );
  router.post(
    '/publico/expedientes/:id/cargo',
    l.cargoIp,
    validar({ params: esquemaParametrosId, body: esquemaCargoConClave }),
    c.cargoPdf,
  );
  return router;
}
