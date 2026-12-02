/**
 * PostgresEventoRepository (T032, research D3).
 * Bajo `pg_advisory_xact_lock` lee el último par (`data-model.md › evento.secuencia`,
 * `evento.hash`), calcula la huella del siguiente e inserta con `clienteActual()`, en la misma
 * transacción que la operación que lo registra (ADR-011). El bloqueo se libera al confirmar.
 */
import type pg from 'pg';
import { clienteActual, hayTransaccionAbierta } from '../../../shared/db/pool.js';
import type { EventoRegistrado, NuevoEvento } from '../domain/evento.js';
import type { RepositorioEventos } from '../domain/evento.repository.js';
import { HASH_INICIAL, calcularHuella, type ContenidoEvento } from '../domain/huella.js';

/** Clave del bloqueo consultivo que serializa la cadena global del historial. */
const CLAVE_BLOQUEO_HISTORIAL = '7246001';

interface FilaSiguiente {
  id: string;
  fecha_hora: Date;
  secuencia: string | null;
  hash: Buffer | null;
}

export class PostgresEventoRepository implements RepositorioEventos {
  constructor(private readonly pool: pg.Pool) {}

  async anexar(evento: NuevoEvento): Promise<EventoRegistrado> {
    if (!hayTransaccionAbierta()) {
      throw new Error('El evento debe anexarse dentro de una transacción de la UnidadDeTrabajo');
    }
    const cliente = clienteActual(this.pool);
    await cliente.query('SELECT pg_advisory_xact_lock($1)', [CLAVE_BLOQUEO_HISTORIAL]);

    // id uuid v7 y fecha del servidor con precisión de milisegundos (la misma que vuelve a
    // leerse como Date), tomados bajo el bloqueo para que sigan el orden de la secuencia.
    const { rows } = await cliente.query<FilaSiguiente>(
      `SELECT uuidv7() AS id,
              date_trunc('milliseconds', clock_timestamp()) AS fecha_hora,
              ultimo.secuencia,
              ultimo.hash
         FROM (SELECT 1) AS x
         LEFT JOIN LATERAL (
           SELECT secuencia, hash FROM historial.evento ORDER BY secuencia DESC LIMIT 1
         ) AS ultimo ON true`,
    );
    const fila = rows[0];
    if (!fila) throw new Error('No se pudo preparar el siguiente evento');

    const secuencia = fila.secuencia === null ? 1n : BigInt(fila.secuencia) + 1n;
    const hashAnterior = fila.hash ?? HASH_INICIAL;
    const contenido: ContenidoEvento = {
      secuencia,
      id: fila.id,
      fechaHora: fila.fecha_hora,
      actorTipo: evento.actor.tipo,
      actorId: evento.actor.id ?? null,
      actorNombreUsuario: evento.actor.nombreUsuario ?? null,
      actorRol: evento.actor.rol ?? null,
      actorAreaId: evento.actor.areaId ?? null,
      actorAreaNombre: evento.actor.areaNombre ?? null,
      accion: evento.accion,
      entidadTipo: evento.entidad.tipo,
      entidadId: evento.entidad.id ?? null,
      entidadEtiqueta: evento.entidad.etiqueta ?? null,
      detalle: evento.detalle,
      eventoCorregidoId: evento.eventoCorregidoId ?? null,
    };
    const hash = calcularHuella(hashAnterior, contenido);

    await cliente.query(
      `INSERT INTO historial.evento
         (secuencia, id, fecha_hora, actor_tipo, actor_id, actor_nombre_usuario, actor_rol,
          actor_area_id, actor_area_nombre, accion, entidad_tipo, entidad_id, entidad_etiqueta,
          detalle, evento_corregido_id, hash_anterior, hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17)`,
      [
        secuencia.toString(),
        contenido.id,
        contenido.fechaHora,
        contenido.actorTipo,
        contenido.actorId,
        contenido.actorNombreUsuario,
        contenido.actorRol,
        contenido.actorAreaId,
        contenido.actorAreaNombre,
        contenido.accion,
        contenido.entidadTipo,
        contenido.entidadId,
        contenido.entidadEtiqueta,
        JSON.stringify(contenido.detalle),
        contenido.eventoCorregidoId,
        hashAnterior,
        hash,
      ],
    );

    return { id: contenido.id, secuencia, fechaHora: contenido.fechaHora, hash };
  }

  async existe(id: string): Promise<boolean> {
    const { rowCount } = await clienteActual(this.pool).query(
      'SELECT 1 FROM historial.evento WHERE id = $1',
      [id],
    );
    return (rowCount ?? 0) > 0;
  }
}
