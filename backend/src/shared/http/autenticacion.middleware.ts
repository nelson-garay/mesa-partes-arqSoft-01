/**
 * `autenticacion` (T063, FR-001): lee la cookie `__Host-sesion`, la valida con el puerto
 * VerificadorSesion (que implementa Administración) y coloca el usuario en `req.usuario` y en el
 * contexto de la petición. Sin una sesión válida responde 401.
 */
import type { Request, RequestHandler } from 'express';
import { NoAutenticadoError } from '../errores.js';
import { NOMBRE_COOKIE_SESION, fijarUsuarioActual, type VerificadorSesion } from './sesion.js';

/** Lee una cookie sin dependencias externas (no se necesita cookie-parser para una sola). */
export function leerCookie(req: Request, nombre: string): string | undefined {
  const cabecera = req.headers.cookie;
  if (!cabecera) return undefined;
  for (const parte of cabecera.split(';')) {
    const separador = parte.indexOf('=');
    if (separador === -1) continue;
    if (parte.slice(0, separador).trim() === nombre) {
      return decodeURIComponent(parte.slice(separador + 1).trim());
    }
  }
  return undefined;
}

export function autenticacion(verificador: VerificadorSesion): RequestHandler {
  return async (req, _res, next) => {
    const token = leerCookie(req, NOMBRE_COOKIE_SESION);
    if (!token) {
      next(new NoAutenticadoError());
      return;
    }
    try {
      const usuario = await verificador.verificar(token);
      if (!usuario) {
        next(new NoAutenticadoError('Su sesión terminó. Inicie sesión nuevamente.'));
        return;
      }
      req.usuario = usuario;
      fijarUsuarioActual(usuario);
      next();
    } catch (error) {
      next(error);
    }
  };
}
