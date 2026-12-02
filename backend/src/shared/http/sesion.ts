/**
 * Puertos de la sesión y contexto de la petición (T035; contracts/api-publica-modulos.md).
 * `VerificadorSesion` lo implementa Administración (T061). El contexto de la petición
 * (AsyncLocalStorage) lo fija el middleware `autenticacion` (T063) y lo leen los adaptadores
 * de historial para armar el actor del evento con el rol y el área vigentes (FR-013, FR-026).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestHandler } from 'express';

export type RolEnSesion =
  'OPERADOR_MESA_PARTES' | 'USUARIO_AREA' | 'DIRECCION_GENERAL' | 'ADMINISTRADOR_SISTEMA';

export interface UsuarioEnSesion {
  id: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: RolEnSesion;
  areaId: string;
  areaNombre: string;
  debeCambiarContrasena: boolean;
  /** Sesión de la petición: la cierra DELETE /sesion y la conserva el cambio de contraseña. */
  sesionId: string;
}

/** Cookie de sesión (research D2): HttpOnly, Secure, SameSite=Strict, Path=/ y sin dominio. */
export const NOMBRE_COOKIE_SESION = '__Host-sesion';

export interface VerificadorSesion {
  /** Aplica inactividad, duración máxima y estado del usuario; `null` si la sesión no vale. */
  verificar(token: string): Promise<UsuarioEnSesion | null>;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Usuario autenticado de la petición (lo coloca el middleware `autenticacion`). */
    usuario?: UsuarioEnSesion;
  }
}

interface ContextoPeticion {
  ip?: string;
  usuario?: UsuarioEnSesion;
}

const almacenPeticion = new AsyncLocalStorage<ContextoPeticion>();

/** Abre el contexto de la petición; va después de express.json() para no perderlo. */
export function contextoPeticion(): RequestHandler {
  return (req, _res, next) => {
    almacenPeticion.run({ ...(req.ip === undefined ? {} : { ip: req.ip }) }, next);
  };
}

/** Ejecuta `fn` con un contexto propio (tareas en segundo plano, comandos, pruebas). */
export function ejecutarConContexto<T>(contexto: ContextoPeticion, fn: () => T): T {
  return almacenPeticion.run(contexto, fn);
}

export function fijarUsuarioActual(usuario: UsuarioEnSesion): void {
  const contexto = almacenPeticion.getStore();
  if (contexto) contexto.usuario = usuario;
}

export function usuarioActual(): UsuarioEnSesion | undefined {
  return almacenPeticion.getStore()?.usuario;
}

export function ipActual(): string | undefined {
  return almacenPeticion.getStore()?.ip;
}
