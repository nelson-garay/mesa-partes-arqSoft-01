/** Esquemas zod de /sesion (T064; contracts/openapi.yaml › /sesion, /sesion/contrasena). */
import { z } from 'zod';

export const esquemaInicioSesion = z.object({
  nombreUsuario: z.string().trim().min(1).max(50),
  contrasena: z.string().min(1).max(128),
});

export const esquemaCambioContrasena = z.object({
  contrasenaActual: z.string().max(128),
  contrasenaNueva: z.string().max(128),
});
