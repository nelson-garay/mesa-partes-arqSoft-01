/** Roles que derivan y reciben expedientes (003, research D10). El Administrador no participa. */
import type { Rol } from '../api/sesion';

export const ROLES_DERIVACION: Rol[] = [
  'OPERADOR_MESA_PARTES',
  'USUARIO_AREA',
  'DIRECCION_GENERAL',
];
