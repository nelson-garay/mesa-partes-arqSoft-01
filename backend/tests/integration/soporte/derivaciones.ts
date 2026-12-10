// Filas de `derivacion.*` insertadas por SQL (003): para probar la migración, la consulta de acceso
// y el ajuste de la 001 antes de que existan las rutas de derivación.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

export type EstadoDePrueba = 'PENDIENTE_RECEPCION' | 'RECIBIDA' | 'DEVUELTA' | 'DERIVADA';

async function insertar(pool: pg.Pool, tabla: string, fila: Record<string, unknown>) {
  const columnas = Object.keys(fila);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ${tabla} (${columnas.join(', ')})
     VALUES (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(fila),
  );
  return rows[0]!.id;
}

export const insertarOperacion = (pool: pg.Pool, cambios: Record<string, unknown> = {}) =>
  insertar(pool, 'derivacion.operacion', {
    tipo: 'DERIVACION',
    usuario_id: randomUUID(),
    clave_idempotencia: randomUUID(),
    ...cambios,
  });

/** Inserta una derivación válida (nace PENDIENTE_RECEPCION) y devuelve su id. */
export async function insertarDerivacion(
  pool: pg.Pool,
  cambios: Record<string, unknown> = {},
): Promise<string> {
  const origen = (cambios.area_origen_id as string | undefined) ?? randomUUID();
  return insertar(pool, 'derivacion.derivacion', {
    operacion_id: cambios.operacion_id ?? (await insertarOperacion(pool)),
    expediente_id: randomUUID(),
    expediente_codigo: 'EXP-2026-000001',
    area_origen_id: origen,
    area_destino_id: randomUUID(),
    responsable_id: randomUUID(),
    responsable_rol: 'OPERADOR_MESA_PARTES',
    responsable_area_id: origen,
    indicaciones: 'Para su atención',
    finalidad: 'ATENCION',
    ...cambios,
  });
}

export const recibir = (pool: pg.Pool, id: string) =>
  pool.query(
    `UPDATE derivacion.derivacion
        SET estado = 'RECIBIDA', recibida_en = now(), recibida_por = $2
      WHERE id = $1`,
    [id, randomUUID()],
  );

/** Cierra la derivación como DEVUELTA o DERIVADA, apuntando a una derivación nueva. */
export async function cerrar(
  pool: pg.Pool,
  id: string,
  estado: 'DEVUELTA' | 'DERIVADA',
): Promise<string> {
  const nueva = await insertarDerivacion(pool);
  await pool.query(
    `UPDATE derivacion.derivacion
        SET estado = $2, cerrada_en = now(), cerrada_por = $3, cerrada_por_derivacion_id = $4
      WHERE id = $1`,
    [id, estado, randomUUID(), nueva],
  );
  return nueva;
}

/** Inserta una derivación y la lleva por transiciones válidas hasta `estado`. */
export async function derivacionEn(
  pool: pg.Pool,
  estado: EstadoDePrueba,
  cambios: Record<string, unknown> = {},
): Promise<string> {
  const id = await insertarDerivacion(pool, cambios);
  if (estado === 'RECIBIDA' || estado === 'DERIVADA') await recibir(pool, id);
  if (estado === 'DEVUELTA' || estado === 'DERIVADA') await cerrar(pool, id, estado);
  return id;
}
