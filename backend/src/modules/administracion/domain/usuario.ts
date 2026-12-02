/**
 * Entidad Usuario (T039, T091; data-model.md › usuario.nombre_usuario, usuario.nombre_completo,
 * usuario.estado, usuario.version, usuario.hash_contrasena_asignada,
 * usuario.debe_cambiar_contrasena): crear, editar, activar, desactivar, cambiar la asignación y
 * reasignar la contraseña, con la protección del último administrador (FR-016).
 */
import { DatosInvalidosError, ReglaNegocioError } from '../../../shared/errores.js';
import type { Asignacion } from './asignacion.js';

export type EstadoUsuario = 'ACTIVO' | 'DESACTIVADO';

/** data-model.md › usuario.nombre_usuario: 3 a 50 caracteres; letras, números, ".", "_" y "-". */
export const FORMATO_NOMBRE_USUARIO = /^[A-Za-z0-9._-]{3,50}$/;

export interface DatosUsuario {
  id: string;
  nombreUsuario: string;
  nombreCompleto: string;
  hashContrasena: string;
  hashContrasenaAsignada: string | null;
  debeCambiarContrasena: boolean;
  estado: EstadoUsuario;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  version: number;
  asignacion: Asignacion;
}

/** Datos para insertar un usuario nuevo con su primera asignación. */
export interface NuevoUsuario {
  nombreUsuario: string;
  nombreCompleto: string;
  hashContrasena: string;
  asignacion: Asignacion;
}

export class Usuario {
  private constructor(private readonly datos: Readonly<DatosUsuario>) {}

  static reconstruir(datos: DatosUsuario): Usuario {
    return new Usuario({ ...datos });
  }

  /**
   * Prepara un usuario nuevo: su contraseña la asignó el administrador, así que debe cambiarla
   * en su primer ingreso (FR-032) y la nueva tendrá que ser distinta de esta (FR-033).
   */
  static nuevo(datos: NuevoUsuario): NuevoUsuario {
    return {
      nombreUsuario: Usuario.validarNombreUsuario(datos.nombreUsuario),
      nombreCompleto: Usuario.validarNombreCompleto(datos.nombreCompleto),
      hashContrasena: datos.hashContrasena,
      asignacion: datos.asignacion,
    };
  }

  static validarNombreUsuario(nombreUsuario: string): string {
    const limpio = nombreUsuario.trim();
    if (!FORMATO_NOMBRE_USUARIO.test(limpio)) {
      throw new DatosInvalidosError(
        'nombreUsuario',
        'El nombre de usuario debe tener de 3 a 50 caracteres: letras, números, punto, guion o guion bajo.',
      );
    }
    return limpio;
  }

  static validarNombreCompleto(nombreCompleto: string): string {
    const limpio = nombreCompleto.trim().replace(/\s+/gu, ' ');
    const largo = [...limpio].length;
    if (largo < 3 || largo > 150) {
      throw new DatosInvalidosError(
        'nombreCompleto',
        'El nombre completo debe tener de 3 a 150 caracteres.',
      );
    }
    return limpio;
  }

  get id(): string {
    return this.datos.id;
  }
  get nombreUsuario(): string {
    return this.datos.nombreUsuario;
  }
  get nombreCompleto(): string {
    return this.datos.nombreCompleto;
  }
  get hashContrasena(): string {
    return this.datos.hashContrasena;
  }
  get hashContrasenaAsignada(): string | null {
    return this.datos.hashContrasenaAsignada;
  }
  get debeCambiarContrasena(): boolean {
    return this.datos.debeCambiarContrasena;
  }
  get estado(): EstadoUsuario {
    return this.datos.estado;
  }
  get activo(): boolean {
    return this.datos.estado === 'ACTIVO';
  }
  get intentosFallidos(): number {
    return this.datos.intentosFallidos;
  }
  get bloqueadoHasta(): Date | null {
    return this.datos.bloqueadoHasta;
  }
  get version(): number {
    return this.datos.version;
  }
  get asignacion(): Asignacion {
    return this.datos.asignacion;
  }

  get esAdministrador(): boolean {
    return this.datos.asignacion.rol === 'ADMINISTRADOR_SISTEMA';
  }

  /** Copia con cambios; el repositorio la guarda con bloqueo optimista por `version`. */
  con(cambios: Partial<Omit<DatosUsuario, 'id' | 'version' | 'asignacion'>>): Usuario {
    return new Usuario({ ...this.datos, ...cambios });
  }

  /** Edita los datos personales (FR-009); hoy, el nombre completo. */
  editar(datos: { nombreCompleto: string }): Usuario {
    return this.con({ nombreCompleto: Usuario.validarNombreCompleto(datos.nombreCompleto) });
  }

  activar(): Usuario {
    return this.con({ estado: 'ACTIVO' });
  }

  /**
   * Desactiva al usuario (FR-008). FR-016: un administrador no se desactiva a sí mismo, y no se
   * desactiva al último Administrador del sistema activo. `administradoresActivos` debe contarse
   * con los administradores vigentes bloqueados en la misma transacción (research D6).
   */
  desactivar(contexto: { actorId: string; administradoresActivos: number }): Usuario {
    if (this.id === contexto.actorId) {
      throw new ReglaNegocioError(
        'Un administrador no puede desactivarse a sí mismo.',
        'NO_PUEDE_DESACTIVARSE',
      );
    }
    this.exigirQueQuedeOtroAdministrador(contexto.administradoresActivos);
    return this.con({ estado: 'DESACTIVADO' });
  }

  /**
   * Cambia el rol y/o el área (FR-012): la asignación vigente se cierra cuando empieza la nueva.
   * No se retira el rol al último Administrador del sistema activo (FR-016).
   */
  cambiarAsignacion(
    nueva: Asignacion,
    contexto: { administradoresActivos: number },
  ): { usuario: Usuario; cerrada: Asignacion; nueva: Asignacion } {
    const vigente = this.datos.asignacion;
    if (vigente.mismoEncargo(nueva)) {
      throw new ReglaNegocioError(
        'El usuario ya tiene ese rol en esa área.',
        'ASIGNACION_SIN_CAMBIOS',
      );
    }
    if (nueva.rol !== 'ADMINISTRADOR_SISTEMA') {
      this.exigirQueQuedeOtroAdministrador(contexto.administradoresActivos);
    }
    return {
      usuario: new Usuario({ ...this.datos, asignacion: nueva }),
      cerrada: vigente.cerrar(nueva.vigenteDesde),
      nueva,
    };
  }

  /**
   * Reasigna la contraseña (FR-032): queda como "asignada" (la nueva que elija el usuario deberá
   * ser distinta, FR-033) y debe cambiarla en su siguiente ingreso.
   */
  reasignarContrasena(hash: string): Usuario {
    return this.con({
      hashContrasena: hash,
      hashContrasenaAsignada: hash,
      debeCambiarContrasena: true,
    });
  }

  /** Si este usuario es un administrador activo, debe quedar al menos otro (FR-016). */
  private exigirQueQuedeOtroAdministrador(administradoresActivos: number): void {
    if (this.esAdministrador && this.activo && administradoresActivos <= 1) {
      throw new ReglaNegocioError(
        'No se puede dejar al sistema sin un Administrador del sistema activo.',
        'ULTIMO_ADMINISTRADOR',
      );
    }
  }
}
