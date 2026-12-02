/**
 * `cambioContrasenaObligatorio` (T063, FR-032): mientras el usuario deba cambiar la contraseña
 * que le asignó el administrador, solo puede consultar o cerrar su sesión y cambiar la
 * contraseña; cualquier otra ruta responde 403 con el código CAMBIO_CONTRASENA_REQUERIDO.
 * Se registra bajo /api/v1, después de `autenticacion`.
 */
import type { Request, RequestHandler } from 'express';
import { AccesoDenegadoError } from '../errores.js';

function permitida(req: Request): boolean {
  if (req.path === '/sesion') return req.method === 'GET' || req.method === 'DELETE';
  return req.path === '/sesion/contrasena' && req.method === 'PUT';
}

export function cambioContrasenaObligatorio(): RequestHandler {
  return (req, _res, next) => {
    if (req.usuario?.debeCambiarContrasena && !permitida(req)) {
      next(
        new AccesoDenegadoError(
          'Debe cambiar la contraseña que le asignó el administrador antes de continuar.',
          'CAMBIO_CONTRASENA_REQUERIDO',
        ),
      );
      return;
    }
    next();
  };
}
