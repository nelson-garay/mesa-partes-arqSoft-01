/** Puerto RepositorioSesiones (T055). Las sesiones nunca se borran: se cierran con un motivo. */
import type { MotivoCierre, NuevaSesion, Sesion, SesionConUsuario } from './sesion.js';

export interface RepositorioSesiones {
  crear(nueva: NuevaSesion): Promise<Sesion>;
  /** Sesión, usuario y asignación vigente en una sola consulta (research D2). */
  buscarPorTokenHash(tokenHash: Buffer): Promise<SesionConUsuario | null>;
  tocar(id: string, ahora: Date): Promise<void>;
  /** Cierra la sesión si sigue abierta; devuelve si la cerró. */
  cerrar(id: string, motivo: MotivoCierre, ahora: Date): Promise<boolean>;
  /** Cierra las sesiones abiertas del usuario, salvo `excepto`; devuelve cuántas cerró. */
  cerrarTodasDelUsuario(
    usuarioId: string,
    motivo: MotivoCierre,
    ahora: Date,
    excepto?: string,
  ): Promise<number>;
}
