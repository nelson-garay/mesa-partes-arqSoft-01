/**
 * Entidad Evento del historial (T031): catálogo de acciones, tipos de actor y de entidad, y las
 * reglas que todo evento debe cumplir antes de anexarse (FR-026, FR-028, FR-030).
 * data-model.md › evento.accion, evento.actor_tipo, evento.entidad_tipo, evento.actor_rol,
 * evento.actor_area_id, evento.actor_area_nombre, evento.actor_id, evento.actor_nombre_usuario,
 * evento.entidad_id, evento.entidad_etiqueta, evento.detalle, evento.evento_corregido_id.
 */
import { ReglaNegocioError } from '../../../shared/errores.js';

/** Catálogo de acciones (data-model.md › evento.accion). Las specs posteriores lo amplían. */
export const ACCIONES = [
  'INICIO_SESION_EXITOSO',
  'INICIO_SESION_FALLIDO',
  'CUENTA_BLOQUEADA',
  'CUENTA_DESBLOQUEADA',
  'SESION_CERRADA',
  'CONTRASENA_CAMBIADA',
  'CONTRASENA_REASIGNADA',
  'ACCESO_DENEGADO',
  'USUARIOS_CONSULTADOS',
  'USUARIO_CONSULTADO',
  'USUARIO_CREADO',
  'USUARIO_EDITADO',
  'USUARIO_ACTIVADO',
  'USUARIO_DESACTIVADO',
  'ASIGNACION_CAMBIADA',
  'AREA_CREADA',
  'AREA_EDITADA',
  'AREA_ACTIVADA',
  'AREA_DESACTIVADA',
  'TIPO_TRAMITE_CREADO',
  'TIPO_TRAMITE_EDITADO',
  'CONDICIONES_TIPO_TRAMITE_CAMBIADAS',
  'TIPO_TRAMITE_ACTIVADO',
  'TIPO_TRAMITE_DESACTIVADO',
  'INTEGRIDAD_VERIFICADA',
  'INTEGRIDAD_ALTERADA',
  'INTEGRIDAD_ERROR',
  'ALERTA_INTEGRIDAD_REVISADA',
  // 002 · Recepción y Notificaciones (research D11). La confirmación del código NO tiene evento
  // propio: va en el detalle de EXPEDIENTE_REGISTRADO (FR-027, research D6).
  'VERIFICACION_CORREO_SOLICITADA',
  'EXPEDIENTE_REGISTRADO',
  'DOCUMENTO_INCORPORADO',
  'EXPEDIENTE_CONSULTADO',
  'DOCUMENTO_DESCARGADO',
  'INGRESO_REVISADO',
  'CARGO_REIMPRESO',
  'NOTIFICACION_PROGRAMADA',
  'NOTIFICACION_ENVIADA',
  'NOTIFICACION_FALLIDA',
  'NOTIFICACION_REENVIO_SOLICITADO',
  'DOCUMENTO_ALTERADO',
  'DOCUMENTOS_VERIFICADOS',
  // 003 · Derivación (research D12). La entidad es el expediente.
  'EXPEDIENTE_DERIVADO',
  'DERIVACION_RECIBIDA',
  'DERIVACION_DEVUELTA',
  'DOCUMENTO_DERIVACION_INCORPORADO',
  // 005 · Respuesta, consulta y archivo (research D7). La entidad es el expediente; en
  // SEGUIMIENTO_DENEGADO y SEGUIMIENTO_BLOQUEADO no hay id (el código puede no existir).
  'RESPUESTA_REGISTRADA',
  'DOCUMENTO_RESPUESTA_INCORPORADO',
  'CONFORMIDAD_VOUCHER_REGISTRADA',
  'EXPEDIENTE_ARCHIVADO',
  'SEGUIMIENTO_CONSULTADO',
  'DOCUMENTO_RESPUESTA_DESCARGADO',
  'SEGUIMIENTO_DENEGADO',
  'SEGUIMIENTO_BLOQUEADO',
  // 007 · Reportes (ADR-022). La entidad es REPORTE y no lleva id: un informe no es un registro.
  'REPORTE_EXPEDIENTES_GENERADO',
  // 004 · Observación y subsanación (ADR-030). La entidad es el expediente; sin migración.
  'OBSERVACION_REGISTRADA',
  'SUBSANACION_RECIBIDA',
  'DOCUMENTO_SUBSANACION_INCORPORADO',
  'DOCUMENTO_SUBSANACION_REEMPLAZADO',
  'DOCUMENTO_SUBSANACION_DESCARGADO',
] as const;
export type AccionEvento = (typeof ACCIONES)[number];

/** data-model.md › evento.entidad_tipo (002 agrega EXPEDIENTE, NOTIFICACION y VERIFICACION_CORREO). */
export const TIPOS_ENTIDAD = [
  'USUARIO',
  'AREA',
  'TIPO_TRAMITE',
  'SESION',
  'HISTORIAL',
  'EXPEDIENTE',
  'NOTIFICACION',
  'VERIFICACION_CORREO',
  'REPORTE',
] as const;
export type TipoEntidad = (typeof TIPOS_ENTIDAD)[number];

/**
 * data-model.md › evento.actor_tipo. ADMINISTRADO (002, FR-028): quien presenta sin cuenta, sin
 * id; `nombreUsuario` lleva "<tipo de documento> <número>".
 */
export const TIPOS_ACTOR = ['USUARIO', 'SISTEMA', 'ANONIMO', 'ADMINISTRADO'] as const;
export type TipoActor = (typeof TIPOS_ACTOR)[number];

export interface ActorEvento {
  tipo: TipoActor;
  id?: string;
  /** Usuario autenticado o, en un intento de inicio de sesión, el usuario intentado (FR-004). */
  nombreUsuario?: string;
  /** Rol y área en el momento de la actuación (FR-013). */
  rol?: string;
  areaId?: string;
  areaNombre?: string;
}

export interface NuevoEvento {
  actor: ActorEvento;
  accion: AccionEvento;
  entidad: { tipo: TipoEntidad; id?: string; etiqueta?: string };
  /** Valores anteriores y nuevos, motivo, resultado. Nunca contraseñas ni hashes. */
  detalle: Record<string, unknown>;
  /** Evento que este corrige (FR-028). */
  eventoCorregidoId?: string;
}

export interface EventoRegistrado {
  id: string;
  secuencia: bigint;
  fechaHora: Date;
  hash: Buffer;
}

/**
 * Claves prohibidas en el detalle, a cualquier profundidad (FR-005, data-model.md › evento.detalle):
 * contraseñas y hashes (001) y, desde 002, la clave de consulta, el código de verificación y el
 * token de envío (FR-027).
 */
const CLAVE_PROHIBIDA = /contrase(n|ñ)a|password|hash|clave.?consulta|codigo.?verificacion|token/i;

function buscarClaveProhibida(valor: unknown, ruta: string): string | null {
  if (Array.isArray(valor)) {
    for (const [i, elemento] of valor.entries()) {
      const encontrada = buscarClaveProhibida(elemento, `${ruta}[${i}]`);
      if (encontrada) return encontrada;
    }
  } else if (valor !== null && typeof valor === 'object') {
    for (const [clave, interno] of Object.entries(valor)) {
      if (CLAVE_PROHIBIDA.test(clave)) return `${ruta}.${clave}`;
      const encontrada = buscarClaveProhibida(interno, `${ruta}.${clave}`);
      if (encontrada) return encontrada;
    }
  }
  return null;
}

const faltan = (...valores: Array<string | undefined>) =>
  valores.some((v) => v === undefined || v === '');

/** Comprueba que el evento cumple las reglas del historial; lanza ReglaNegocioError si no. */
export function validarNuevoEvento(evento: NuevoEvento): void {
  if (!(ACCIONES as readonly string[]).includes(evento.accion)) {
    throw new ReglaNegocioError(
      `Acción de historial desconocida: ${evento.accion}`,
      'EVENTO_INVALIDO',
    );
  }
  if (!(TIPOS_ENTIDAD as readonly string[]).includes(evento.entidad.tipo)) {
    throw new ReglaNegocioError(
      `Tipo de entidad desconocido: ${evento.entidad.tipo}`,
      'EVENTO_INVALIDO',
    );
  }

  const { actor } = evento;
  if (!(TIPOS_ACTOR as readonly string[]).includes(actor.tipo)) {
    throw new ReglaNegocioError(`Tipo de actor desconocido: ${actor.tipo}`, 'EVENTO_INVALIDO');
  }
  if (
    actor.tipo === 'USUARIO' &&
    faltan(actor.id, actor.nombreUsuario, actor.rol, actor.areaId, actor.areaNombre)
  ) {
    // FR-026: todo evento de un usuario guarda su rol y su área de ese momento.
    throw new ReglaNegocioError(
      'Un evento de usuario debe indicar su id, nombre de usuario, rol y área',
      'EVENTO_INVALIDO',
    );
  }
  if (actor.tipo === 'ADMINISTRADO') {
    if (faltan(actor.nombreUsuario)) {
      throw new ReglaNegocioError(
        'Un evento del administrado debe indicar su tipo y número de documento',
        'EVENTO_INVALIDO',
      );
    }
    if (actor.id !== undefined) {
      throw new ReglaNegocioError(
        'Un evento del administrado no lleva id: no tiene cuenta (FR-028)',
        'EVENTO_INVALIDO',
      );
    }
  }
  if (actor.tipo === 'ANONIMO' && faltan(actor.nombreUsuario)) {
    throw new ReglaNegocioError(
      'Un evento anónimo debe indicar el usuario intentado',
      'EVENTO_INVALIDO',
    );
  }

  if (
    evento.detalle === null ||
    typeof evento.detalle !== 'object' ||
    Array.isArray(evento.detalle)
  ) {
    throw new ReglaNegocioError('El detalle del evento debe ser un objeto', 'EVENTO_INVALIDO');
  }
  const prohibida = buscarClaveProhibida(evento.detalle, 'detalle');
  if (prohibida) {
    throw new ReglaNegocioError(
      `El detalle del evento no puede contener contraseñas, hashes, claves de consulta, códigos de verificación ni tokens (${prohibida})`,
      'EVENTO_INVALIDO',
    );
  }
}
