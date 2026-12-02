/**
 * Puerto ListaBloqueadas (T053, research D1): contraseñas comunes y términos del instituto.
 * Las entradas y las consultas usan la forma comparable de `politica-contrasena.ts`
 * (NFKC, minúsculas, sin tildes y sin espacios).
 */
export interface ListaBloqueadas {
  /** ¿La contraseña (en forma comparable) es exactamente una contraseña común? */
  esComun(clave: string): boolean;
  /** Términos institucionales en forma comparable; se rechaza la contraseña que contenga alguno. */
  terminosInstitucionales(): readonly string[];
}
