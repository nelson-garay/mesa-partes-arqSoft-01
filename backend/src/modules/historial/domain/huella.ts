/**
 * Cadena de huellas del historial (T031, research D3, ADR-003).
 * hash = SHA-256(hash_anterior ‖ JCS(evento sin hash)); el primer evento usa 32 bytes en cero.
 * JCS es el JSON canónico de RFC 8785: el mismo contenido produce siempre la misma huella.
 * data-model.md › evento.hash_anterior, evento.hash.
 */
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';

export const HASH_INICIAL: Buffer = Buffer.alloc(32);

/** Todos los campos del evento que entran en la huella (todos menos hash_anterior y hash). */
export interface ContenidoEvento {
  secuencia: bigint;
  id: string;
  fechaHora: Date;
  actorTipo: string;
  actorId: string | null;
  actorNombreUsuario: string | null;
  actorRol: string | null;
  actorAreaId: string | null;
  actorAreaNombre: string | null;
  accion: string;
  entidadTipo: string;
  entidadId: string | null;
  entidadEtiqueta: string | null;
  detalle: Record<string, unknown>;
  eventoCorregidoId: string | null;
}

/** JSON canónico (RFC 8785) con los nombres de columna de historial.evento. */
export function contenidoCanonico(e: ContenidoEvento): string {
  const json = canonicalize({
    secuencia: e.secuencia.toString(),
    id: e.id,
    fecha_hora: e.fechaHora.toISOString(),
    actor_tipo: e.actorTipo,
    actor_id: e.actorId,
    actor_nombre_usuario: e.actorNombreUsuario,
    actor_rol: e.actorRol,
    actor_area_id: e.actorAreaId,
    actor_area_nombre: e.actorAreaNombre,
    accion: e.accion,
    entidad_tipo: e.entidadTipo,
    entidad_id: e.entidadId,
    entidad_etiqueta: e.entidadEtiqueta,
    detalle: e.detalle,
    evento_corregido_id: e.eventoCorregidoId,
  });
  if (json === undefined) {
    throw new Error('No se pudo serializar el evento');
  }
  return json;
}

export function calcularHuella(hashAnterior: Buffer, evento: ContenidoEvento): Buffer {
  return createHash('sha256')
    .update(hashAnterior)
    .update(Buffer.from(contenidoCanonico(evento), 'utf8'))
    .digest();
}
