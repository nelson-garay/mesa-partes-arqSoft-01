/**
 * Entidad Usuario (T039; data-model.md › usuario.nombre_usuario, usuario.nombre_completo,
 * usuario.estado, usuario.version). T091 (US3) completa editar, activar, desactivar y reasignar.
 */
import { DatosInvalidosError } from '../../../shared/errores.js';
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

  /** Copia con cambios; el repositorio la guarda con bloqueo optimista por `version`. */
  con(cambios: Partial<Omit<DatosUsuario, 'id' | 'version' | 'asignacion'>>): Usuario {
    return new Usuario({ ...this.datos, ...cambios });
  }
}
