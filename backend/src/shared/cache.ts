/**
 * Puerto AlmacenCache (ADR-006): lo mínimo que la caché necesita de Redis. Lo cumple el cliente
 * de `redis` creado en main.ts; así ningún módulo depende de la biblioteca. La caché es
 * prescindible: quien la usa debe seguir funcionando si cualquiera de estas operaciones falla.
 */
export interface AlmacenCache {
  get(clave: string): Promise<string | null>;
  set(clave: string, valor: string, opciones: { EX: number }): Promise<unknown>;
  del(claves: string[]): Promise<unknown>;
}
