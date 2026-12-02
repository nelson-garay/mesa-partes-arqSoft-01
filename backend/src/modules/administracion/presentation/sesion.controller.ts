/**
 * SesionController (T064): traduce HTTP a los casos de uso de la sesión y arma la respuesta
 * SesionActual del contrato. La cookie `__Host-sesion` lleva solo el token opaco.
 */
import type { CookieOptions, Request, Response } from 'express';
import { NOMBRE_COOKIE_SESION, type UsuarioEnSesion } from '../../../shared/http/sesion.js';
import type { CambiarContrasenaUseCase } from '../application/cambiar-contrasena.use-case.js';
import type { CerrarSesionUseCase } from '../application/cerrar-sesion.use-case.js';
import type { IniciarSesionUseCase } from '../application/iniciar-sesion.use-case.js';
import type { esquemaCambioContrasena, esquemaInicioSesion } from './sesion.schema.js';
import type { z } from 'zod';

/** HttpOnly (JavaScript no la lee), Secure, SameSite=Strict, Path=/ y sin dominio (`__Host-`). */
const OPCIONES_COOKIE: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
};

export function aSesionActual(usuario: UsuarioEnSesion) {
  return {
    usuario: {
      id: usuario.id,
      nombreUsuario: usuario.nombreUsuario,
      nombreCompleto: usuario.nombreCompleto,
      rol: usuario.rol,
      area: { id: usuario.areaId, nombre: usuario.areaNombre },
    },
    debeCambiarContrasena: usuario.debeCambiarContrasena,
  };
}

function usuarioDe(req: Request): UsuarioEnSesion {
  if (!req.usuario) throw new Error('La ruta requiere el middleware de autenticación');
  return req.usuario;
}

export class SesionController {
  constructor(
    private readonly iniciar: IniciarSesionUseCase,
    private readonly cerrar: CerrarSesionUseCase,
    private readonly cambiar: CambiarContrasenaUseCase,
  ) {}

  iniciarSesion = async (req: Request, res: Response): Promise<void> => {
    const credenciales = req.body as z.infer<typeof esquemaInicioSesion>;
    const { token, usuario } = await this.iniciar.ejecutar(credenciales);
    res.cookie(NOMBRE_COOKIE_SESION, token, OPCIONES_COOKIE);
    res.json(aSesionActual(usuario));
  };

  obtener = (req: Request, res: Response): void => {
    res.json(aSesionActual(usuarioDe(req)));
  };

  cerrarSesion = async (req: Request, res: Response): Promise<void> => {
    await this.cerrar.ejecutar({ sesionId: usuarioDe(req).sesionId });
    res.clearCookie(NOMBRE_COOKIE_SESION, OPCIONES_COOKIE);
    res.status(204).end();
  };

  cambiarContrasena = async (req: Request, res: Response): Promise<void> => {
    const usuario = usuarioDe(req);
    const cuerpo = req.body as z.infer<typeof esquemaCambioContrasena>;
    await this.cambiar.ejecutar({
      usuarioId: usuario.id,
      sesionId: usuario.sesionId,
      contrasenaActual: cuerpo.contrasenaActual,
      contrasenaNueva: cuerpo.contrasenaNueva,
    });
    res.status(204).end();
  };
}
