/**
 * Texto de cada motivo de rechazo de una contraseña (FR-033; contracts/openapi.yaml ›
 * ProblemaContrasena), con el mínimo vigente, que es configurable. Lo usan el cambio de
 * contraseña y los mensajes de error de la gestión de usuarios.
 */
export function textoDelMotivo(motivo: string, minimo: number | undefined): string {
  switch (motivo) {
    case 'MUY_CORTA':
      return `Es muy corta: debe tener al menos ${minimo ?? 15} caracteres.`;
    case 'MUY_LARGA':
      return 'Es muy larga: el máximo es de 128 caracteres.';
    case 'BLOQUEADA':
      return 'Es una contraseña común o contiene un término del instituto.';
    case 'IGUAL_AL_USUARIO':
      return 'No debe contener su nombre de usuario.';
    case 'IGUAL_A_LA_ASIGNADA':
      return 'Debe ser distinta de la contraseña que le asignó el administrador.';
    case 'CONTRASENA_ACTUAL_INCORRECTA':
      return 'La contraseña actual no es correcta.';
    default:
      return 'La contraseña no cumple la política del sistema.';
  }
}
