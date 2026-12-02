/** Puerto RepositorioUsuarios (T040, ampliado en US1 y en US3 por T092). */
import type { Asignacion, AsignacionRegistrada } from './asignacion.js';
import type { EstadoAcceso } from './politica-bloqueo.js';
import type { Rol } from './rol.js';
import type { EstadoUsuario, NuevoUsuario, Usuario } from './usuario.js';

export interface FiltrosUsuarios {
  estado?: EstadoUsuario;
  /** Rol de la asignación vigente. */
  rol?: Rol;
  /** Área de la asignación vigente (FR-020: así se identifica quién usa un área). */
  areaId?: string;
  /** Busca en el nombre de usuario o en el nombre completo, sin distinguir mayúsculas ni tildes. */
  q?: string;
  pagina: number;
  tamanoPagina: number;
}

export interface PaginaUsuarios {
  elementos: Usuario[];
  total: number;
}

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
  /** Usuario con su asignación vigente, o null. Con `bloquear`, FOR UPDATE de su fila. */
  obtener(id: string, opciones?: { bloquear?: boolean }): Promise<Usuario | null>;
  /** Inserta el usuario con su primera asignación. Rechaza un nombre de usuario repetido. */
  crear(nuevo: NuevoUsuario): Promise<Usuario>;
  /** Guarda los cambios si `version` no cambió (bloqueo optimista); si cambió, ConflictoVersionError. */
  actualizar(usuario: Usuario): Promise<Usuario>;
  /**
   * Guarda el estado de acceso (intentos, bloqueo y, si se recalculó, el hash) SIN cambiar
   * `version`: iniciar sesión no debe invalidar la edición que un administrador tenga abierta.
   */
  guardarAcceso(id: string, estado: EstadoAcceso & { hashContrasena?: string }): Promise<void>;
  /**
   * Guarda la contraseña que eligió el propio usuario (vacía la asignada y quita el cambio
   * pendiente) SIN cambiar `version`, por la misma razón: no es una edición de un administrador
   * y no debe invalidar la ficha que otro tenga abierta (respondería 412 sin motivo).
   */
  guardarContrasenaPropia(id: string, hashContrasena: string): Promise<void>;
  /** ¿Hay o hubo alguna asignación de Administrador del sistema? */
  existeAdministrador(): Promise<boolean>;

  /** Página de usuarios con su asignación vigente, filtrada. */
  listar(filtros: FiltrosUsuarios): Promise<PaginaUsuarios>;
  /** Todas las asignaciones del usuario, de la más reciente a la más antigua (FR-012). */
  historialAsignaciones(usuarioId: string): Promise<AsignacionRegistrada[]>;
  /** Rol y área que tenía el usuario en esa fecha, o null (SC-008). */
  asignacionVigenteEn(usuarioId: string, fecha: Date): Promise<Asignacion | null>;
  /** Cierra la asignación vigente y abre la nueva (FR-012), en la transacción en curso. */
  cambiarAsignacion(
    usuarioId: string,
    cambio: { cerrada: Asignacion; nueva: Asignacion },
  ): Promise<void>;
  /**
   * Cuenta los Administradores del sistema activos con su asignación vigente, bloqueándolos
   * (FOR UPDATE) hasta el fin de la transacción: dos administradores no pueden desactivarse
   * entre sí a la vez (FR-016, research D6).
   */
  contarAdministradoresActivos(): Promise<number>;
}
