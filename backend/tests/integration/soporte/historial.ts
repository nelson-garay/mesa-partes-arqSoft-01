// Ayuda para las pruebas de la verificación de integridad (T070, T071): manipula el historial
// "por fuera del sistema", como lo haría alguien con acceso de superusuario a PostgreSQL (con el
// disparador desactivado) o al archivo del ancla, y deja todo como estaba al terminar.
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import type pg from 'pg';
import type { Express } from 'express';
import request from 'supertest';
import {
  calcularHuella,
  type ContenidoEvento,
} from '../../../src/modules/historial/domain/huella.js';
import { CSRF } from './aplicacion.js';

export interface FilaEvento {
  secuencia: string;
  id: string;
  fecha_hora: Date;
  actor_tipo: string;
  actor_id: string | null;
  actor_nombre_usuario: string | null;
  actor_rol: string | null;
  actor_area_id: string | null;
  actor_area_nombre: string | null;
  accion: string;
  entidad_tipo: string;
  entidad_id: string | null;
  entidad_etiqueta: string | null;
  detalle: Record<string, unknown>;
  evento_corregido_id: string | null;
  hash_anterior: Buffer;
  hash: Buffer;
}

export function aContenido(f: FilaEvento): ContenidoEvento {
  return {
    secuencia: BigInt(f.secuencia),
    id: f.id,
    fechaHora: f.fecha_hora,
    actorTipo: f.actor_tipo,
    actorId: f.actor_id,
    actorNombreUsuario: f.actor_nombre_usuario,
    actorRol: f.actor_rol,
    actorAreaId: f.actor_area_id,
    actorAreaNombre: f.actor_area_nombre,
    accion: f.accion,
    entidadTipo: f.entidad_tipo,
    entidadId: f.entidad_id,
    entidadEtiqueta: f.entidad_etiqueta,
    detalle: f.detalle,
    eventoCorregidoId: f.evento_corregido_id,
  };
}

export async function eventos(su: pg.Pool): Promise<FilaEvento[]> {
  const { rows } = await su.query<FilaEvento>('SELECT * FROM historial.evento ORDER BY secuencia');
  return rows;
}

/** Ejecuta `fn` como superusuario en una transacción con los disparadores del historial apagados. */
export async function sinDisparadores(
  su: pg.Pool,
  fn: (cliente: pg.PoolClient) => Promise<void>,
): Promise<void> {
  const cliente = await su.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query('ALTER TABLE historial.evento DISABLE TRIGGER USER');
    await fn(cliente);
    await cliente.query('ALTER TABLE historial.evento ENABLE TRIGGER USER');
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

/** Recalcula la huella de cada evento desde `desde` hasta el final, como haría un atacante. */
export async function recalcularCadena(cliente: pg.PoolClient, desde: bigint): Promise<void> {
  const { rows } = await cliente.query<FilaEvento>(
    'SELECT * FROM historial.evento ORDER BY secuencia',
  );
  let anterior: Buffer = Buffer.alloc(32);
  for (const fila of rows) {
    const secuencia = BigInt(fila.secuencia);
    if (secuencia >= desde) {
      const hash = calcularHuella(anterior, aContenido(fila));
      await cliente.query(
        'UPDATE historial.evento SET hash_anterior = $2, hash = $3 WHERE secuencia = $1',
        [fila.secuencia, anterior, hash],
      );
      anterior = hash;
    } else {
      anterior = fila.hash;
    }
  }
}

/** Inserta un evento falso en la posición `secuencia`, renumerando los siguientes. */
export async function insertarEnMedio(cliente: pg.PoolClient, secuencia: bigint): Promise<void> {
  await cliente.query(
    'UPDATE historial.evento SET secuencia = secuencia + 1000000 WHERE secuencia >= $1',
    [secuencia.toString()],
  );
  await cliente.query(
    'UPDATE historial.evento SET secuencia = secuencia - 1000000 + 1 WHERE secuencia >= 1000000',
  );
  await cliente.query(
    `INSERT INTO historial.evento
       (secuencia, id, fecha_hora, actor_tipo, accion, entidad_tipo, entidad_etiqueta, detalle,
        hash_anterior, hash)
     VALUES ($1, $2, now(), 'SISTEMA', 'AREA_CREADA', 'AREA', 'Área insertada', '{}',
             decode(repeat('00', 32), 'hex'), decode(repeat('00', 32), 'hex'))`,
    [secuencia.toString(), randomUUID()],
  );
  await recalcularCadena(cliente, secuencia);
}

/**
 * Guarda el historial y el ancla, y devuelve la función que los deja como estaban (las
 * verificaciones y alertas creadas mientras tanto se conservan).
 */
export async function respaldarHistorial(su: pg.Pool, rutaAncla: string) {
  await su.query('DROP TABLE IF EXISTS public.respaldo_evento');
  await su.query('CREATE TABLE public.respaldo_evento AS SELECT * FROM historial.evento');
  let ancla: string | null;
  try {
    ancla = await readFile(rutaAncla, 'utf8');
  } catch {
    ancla = null;
  }
  return async function restaurar(): Promise<void> {
    // La línea del último evento (el INTEGRIDAD_* de la verificación) se anexa justo después de
    // confirmar; si llegara después de restaurar el archivo, quedaría una línea huérfana.
    await esperarAnclaAlDia(su, rutaAncla);
    await sinDisparadores(su, async (c) => {
      await c.query('DELETE FROM historial.evento');
      await c.query('INSERT INTO historial.evento SELECT * FROM public.respaldo_evento');
    });
    await su.query('DROP TABLE public.respaldo_evento');
    if (ancla === null) await rm(rutaAncla, { force: true });
    else await writeFile(rutaAncla, ancla, 'utf8');
  };
}

/** Espera a que el ancla tenga la línea del último evento del historial (máximo 5 s). */
export async function esperarAnclaAlDia(su: pg.Pool, rutaAncla: string): Promise<void> {
  const { rows } = await su.query<{ max: string | null }>(
    'SELECT max(secuencia) AS max FROM historial.evento',
  );
  const ultima = rows[0]?.max;
  if (!ultima) return;
  const limite = Date.now() + 5_000;
  while (Date.now() < limite) {
    const texto = await readFile(rutaAncla, 'utf8').catch(() => '');
    if (texto.split('\n').some((l) => l.split('|')[1] === ultima)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`El ancla no recibió la línea del evento ${ultima}`);
}

/** Quita del ancla la línea de esa secuencia. */
export async function quitarLineaDelAncla(rutaAncla: string, secuencia: bigint): Promise<void> {
  const lineas = (await readFile(rutaAncla, 'utf8')).split('\n');
  await writeFile(
    rutaAncla,
    lineas.filter((l) => l.split('|')[1] !== secuencia.toString()).join('\n'),
    'utf8',
  );
}

const TERMINALES = ['CORRECTA', 'ALTERADA', 'ERROR'];

export interface VerificacionJson {
  id: string;
  origen: string;
  estado: string;
  iniciadaEn: string | null;
  finalizadaEn: string | null;
  eventosVerificados: number;
  primeraSecuenciaAfectada: number | null;
}

/** Espera a que la verificación termine (la ejecuta el worker de pg-boss). */
export async function esperarVerificacion(
  app: Express,
  cookie: string,
  id: string,
): Promise<VerificacionJson> {
  const limite = Date.now() + 30_000;
  for (;;) {
    const res = await request(app)
      .get(`/api/v1/historial/verificaciones/${id}`)
      .set('Cookie', cookie);
    if (res.status !== 200) throw new Error(`GET verificación respondió ${res.status}`);
    const v = res.body as VerificacionJson;
    if (TERMINALES.includes(v.estado)) return v;
    if (Date.now() > limite) throw new Error(`La verificación sigue en ${v.estado}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Pide una verificación a pedido y espera su resultado. */
export async function verificarAhora(app: Express, cookie: string): Promise<VerificacionJson> {
  const res = await request(app)
    .post('/api/v1/historial/verificaciones')
    .set(CSRF)
    .set('Cookie', cookie);
  if (res.status !== 202) {
    throw new Error(`POST verificaciones respondió ${res.status}: ${JSON.stringify(res.body)}`);
  }
  return esperarVerificacion(app, cookie, (res.body as VerificacionJson).id);
}
