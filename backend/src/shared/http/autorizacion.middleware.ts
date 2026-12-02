/**
 * Autorización por rol (T038, FR-014, FR-015). `crearRequerirRol(registrar)` la crea main.ts
 * inyectando la función que registra ACCESO_DENEGADO en el historial; así src/shared no importa
 * ningún módulo. Si el rol no está permitido, se registra el intento y se responde 403, aunque
 * el registro falle (el acceso nunca se concede por un error del historial).
 */
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { AccesoDenegadoError, NoAutenticadoError } from '../errores.js';
import type { RolEnSesion, UsuarioEnSesion } from './sesion.js';

export interface IntentoDenegado {
  usuario: UsuarioEnSesion;
  metodo: string;
  ruta: string;
  rolesPermitidos: RolEnSesion[];
}

export type RegistrarAccesoDenegado = (intento: IntentoDenegado) => Promise<void>;

export type RequerirRol = (...roles: RolEnSesion[]) => RequestHandler;

export function crearRequerirRol(
  registrar: RegistrarAccesoDenegado,
  logger?: Pick<Logger, 'error'>,
): RequerirRol {
  return (...rolesPermitidos) =>
    async (req, _res, next) => {
      const usuario = req.usuario;
      if (!usuario) {
        next(new NoAutenticadoError());
        return;
      }
      if (rolesPermitidos.includes(usuario.rol)) {
        next();
        return;
      }
      try {
        await registrar({
          usuario,
          metodo: req.method,
          ruta: `${req.baseUrl}${req.path}`,
          rolesPermitidos,
        });
      } catch (error) {
        logger?.error({ err: error }, 'No se pudo registrar el acceso denegado');
      }
      next(new AccesoDenegadoError('Su rol no permite realizar esta operación.'));
    };
}
