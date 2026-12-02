/** Puerto RepositorioUsuarios (T040, ampliado en US1). T092 (US3) agrega listado, historial, etc. */
import type { EstadoAcceso } from './politica-bloqueo.js';
import type { NuevoUsuario, Usuario } from './usuario.js';

export interface RepositorioUsuarios {
  /**
   * Búsqueda sin distinguir mayúsculas ni espacios extremos (usuario.nombre_usuario_normalizado).
   * Con `bloquear`, dentro de una transacción toma la fila con FOR UPDATE: dos intentos de
   * inicio de sesión simultáneos de la misma cuenta se cuentan uno tras otro.
   */
  buscarPorNombreUsuario(
    nombreUsuario: string,
    opciones?: { bloquear?: boolean },
  ): Promise<Usuario | null>;
  /** Usuario con su asignación vigente, o null. */
  obtener(id: string): Promise<Usuario | null>;
  /** Inserta el usuario con su primera asignación. Rechaza un nombre de usuario repetido. */
  crear(nuevo: NuevoUsuario): Promise<Usuario>;
  /** Guarda los cambios si `version` no cambió (bloqueo optimista); si cambió, ConflictoVersionError. */
  actualizar(usuario: Usuario): Promise<Usuario>;
  /**
   * Guarda el estado de acceso (intentos, bloqueo y, si se recalculó, el hash) SIN cambiar
   * `version`: iniciar sesión no debe invalidar la edición que un administrador tenga abierta.
   */
  guardarAcceso(id: string, estado: EstadoAcceso & { hashContrasena?: string }): Promise<void>;
  /** ¿Hay o hubo alguna asignación de Administrador del sistema? */
  existeAdministrador(): Promise<boolean>;
}
