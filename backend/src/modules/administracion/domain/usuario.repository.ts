/** Puerto RepositorioUsuarios (T040). T092 (US3) agrega listado, historial de asignaciones, etc. */
import type { NuevoUsuario, Usuario } from './usuario.js';

export interface RepositorioUsuarios {
  /** Búsqueda sin distinguir mayúsculas ni espacios extremos (usuario.nombre_usuario_normalizado). */
  buscarPorNombreUsuario(nombreUsuario: string): Promise<Usuario | null>;
  /** Usuario con su asignación vigente, o null. */
  obtener(id: string): Promise<Usuario | null>;
  /** Inserta el usuario con su primera asignación. Rechaza un nombre de usuario repetido. */
  crear(nuevo: NuevoUsuario): Promise<Usuario>;
  /** Guarda los cambios si `version` no cambió (bloqueo optimista); si cambió, ConflictoVersionError. */
  actualizar(usuario: Usuario): Promise<Usuario>;
  /** ¿Hay o hubo alguna asignación de Administrador del sistema? */
  existeAdministrador(): Promise<boolean>;
}
