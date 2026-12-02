/**
 * Esquemas zod de /usuarios (T098; contracts/openapi.yaml › /usuarios y subrecursos). Solo la
 * forma: el formato del nombre de usuario, la longitud del nombre completo y la política de
 * contraseñas los valida el dominio (research D5), que responde con los mismos mensajes que el
 * comando de instalación.
 */
import { z } from 'zod';
import { ROLES } from '../domain/rol.js';

const ESTADOS_USUARIO = ['ACTIVO', 'DESACTIVADO'] as const;

export const esquemaId = z.object({ id: z.uuid() });

export const esquemaFiltrosUsuarios = z.object({
  estado: z.enum(ESTADOS_USUARIO).optional(),
  rol: z.enum(ROLES).optional(),
  areaId: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  tamanoPagina: z.coerce.number().int().min(1).max(100).default(20),
});

export const esquemaCrearUsuario = z.object({
  nombreUsuario: z.string().max(100),
  nombreCompleto: z.string().max(300),
  rol: z.enum(ROLES),
  areaId: z.uuid(),
  contrasenaInicial: z.string().max(128),
});

export const esquemaEditarUsuario = z.object({
  nombreCompleto: z.string().max(300),
});

export const esquemaAsignacion = z.object({
  rol: z.enum(ROLES),
  areaId: z.uuid(),
});

export const esquemaEstadoUsuario = z.object({
  estado: z.enum(ESTADOS_USUARIO),
});

export const esquemaReasignarContrasena = z.object({
  contrasenaNueva: z.string().max(128),
});
