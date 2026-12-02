/** Roles del sistema (T039, FR-011; data-model.md › asignacion.rol). Exactamente cuatro. */
export const ROLES = [
  'OPERADOR_MESA_PARTES',
  'USUARIO_AREA',
  'DIRECCION_GENERAL',
  'ADMINISTRADOR_SISTEMA',
] as const;

export type Rol = (typeof ROLES)[number];

export const NOMBRES_DE_ROL: Record<Rol, string> = {
  OPERADOR_MESA_PARTES: 'Operador de Mesa de Partes',
  USUARIO_AREA: 'Usuario de área',
  DIRECCION_GENERAL: 'Dirección General',
  ADMINISTRADOR_SISTEMA: 'Administrador del sistema',
};

export function esRol(valor: string): valor is Rol {
  return (ROLES as readonly string[]).includes(valor);
}
