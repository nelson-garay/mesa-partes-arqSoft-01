/**
 * Entidad Sesion del personal (T055, research D2; data-model.md › sesion.ultima_actividad,
 * sesion.expira_absoluta, sesion.cerrada_en, sesion.motivo_cierre).
 * Una sesión es válida si no está cerrada, tuvo actividad dentro del periodo de inactividad
 * (FR-003), no superó su duración máxima (FR-034) y su usuario sigue activo (FR-008).
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Rol } from './rol.js';
import type { Usuario } from './usuario.js';

export type MotivoCierre =
  | 'CIERRE_USUARIO'
  | 'INACTIVIDAD'
  | 'DURACION_MAXIMA'
  | 'USUARIO_DESACTIVADO'
  | 'CONTRASENA_REASIGNADA'
  | 'CONTRASENA_CAMBIADA';

export type EstadoSesion = 'VIGENTE' | 'CERRADA' | 'INACTIVIDAD' | 'DURACION_MAXIMA';

/** La última actividad se guarda como máximo una vez por minuto (research D2). */
const INTERVALO_ACTIVIDAD_MS = 60_000;

export class Sesion {
  constructor(
    readonly id: string,
    readonly usuarioId: string,
    readonly creadaEn: Date,
    readonly ultimaActividad: Date,
    readonly expiraAbsoluta: Date,
    readonly cerradaEn: Date | null,
    readonly motivoCierre: MotivoCierre | null,
  ) {}

  estado(ahora: Date, inactividadMinutos: number): EstadoSesion {
    if (this.cerradaEn !== null) return 'CERRADA';
    if (this.expiraAbsoluta.getTime() <= ahora.getTime()) return 'DURACION_MAXIMA';
    if (this.ultimaActividad.getTime() + inactividadMinutos * 60_000 <= ahora.getTime()) {
      return 'INACTIVIDAD';
    }
    return 'VIGENTE';
  }

  debeActualizarActividad(ahora: Date): boolean {
    return ahora.getTime() - this.ultimaActividad.getTime() >= INTERVALO_ACTIVIDAD_MS;
  }
}

export interface NuevaSesion {
  /** SHA-256 del token: el token nunca se guarda (data-model.md › sesion.token_hash). */
  tokenHash: Buffer;
  usuarioId: string;
  creadaEn: Date;
  expiraAbsoluta: Date;
}

export interface SesionConUsuario {
  sesion: Sesion;
  usuario: Usuario;
}

/** Datos del usuario autenticado que la API coloca en la petición (UsuarioEnSesion). */
export interface UsuarioAutenticado {
  id: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: Rol;
  areaId: string;
  areaNombre: string;
  debeCambiarContrasena: boolean;
  sesionId: string;
}

export function usuarioAutenticado(usuario: Usuario, sesionId: string): UsuarioAutenticado {
  return {
    id: usuario.id,
    nombreUsuario: usuario.nombreUsuario,
    nombreCompleto: usuario.nombreCompleto,
    rol: usuario.asignacion.rol,
    areaId: usuario.asignacion.areaId,
    areaNombre: usuario.asignacion.areaNombre,
    debeCambiarContrasena: usuario.debeCambiarContrasena,
    sesionId,
  };
}

/** Token opaco de 32 bytes aleatorios en base64url (43 caracteres), nuevo en cada inicio. */
export function generarToken(): string {
  return randomBytes(32).toString('base64url');
}

const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function tokenBienFormado(token: string): boolean {
  return FORMATO_TOKEN.test(token);
}

export function hashDeToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
