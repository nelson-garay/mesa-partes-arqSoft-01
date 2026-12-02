/**
 * Puerto RegistroHistorial (T040): lo que Administración necesita del Historial.
 * Si no se indica `actor`, el adaptador usa el usuario en sesión con su rol y su área vigentes
 * (FR-013, FR-026).
 */
import type { Rol } from './rol.js';

export type ActorExplicito =
  | { tipo: 'SISTEMA' }
  | { tipo: 'ANONIMO'; nombreUsuario: string }
  | {
      tipo: 'USUARIO';
      id: string;
      nombreUsuario: string;
      rol: Rol;
      areaId: string;
      areaNombre: string;
    };

export interface EventoAdministracion {
  accion:
    | 'INICIO_SESION_EXITOSO'
    | 'INICIO_SESION_FALLIDO'
    | 'CUENTA_BLOQUEADA'
    | 'CUENTA_DESBLOQUEADA'
    | 'SESION_CERRADA'
    | 'CONTRASENA_CAMBIADA'
    | 'CONTRASENA_REASIGNADA'
    | 'ACCESO_DENEGADO'
    | 'USUARIOS_CONSULTADOS'
    | 'USUARIO_CONSULTADO'
    | 'USUARIO_CREADO'
    | 'USUARIO_EDITADO'
    | 'USUARIO_ACTIVADO'
    | 'USUARIO_DESACTIVADO'
    | 'ASIGNACION_CAMBIADA'
    | 'AREA_CREADA'
    | 'AREA_EDITADA'
    | 'AREA_ACTIVADA'
    | 'AREA_DESACTIVADA'
    | 'TIPO_TRAMITE_CREADO'
    | 'TIPO_TRAMITE_EDITADO'
    | 'CONDICIONES_TIPO_TRAMITE_CAMBIADAS'
    | 'TIPO_TRAMITE_ACTIVADO'
    | 'TIPO_TRAMITE_DESACTIVADO';
  entidad: { tipo: 'USUARIO' | 'AREA' | 'TIPO_TRAMITE' | 'SESION'; id?: string; etiqueta?: string };
  /** Valores anteriores y nuevos, motivo. Nunca contraseñas ni hashes. */
  detalle: Record<string, unknown>;
  actor?: ActorExplicito;
}

export interface RegistroHistorial {
  registrar(evento: EventoAdministracion): Promise<void>;
}
