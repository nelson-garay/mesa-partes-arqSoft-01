/**
 * PostgresObservacionRepository (data-model.md › observacion.*, subsanacion.*). Solo inserciones y
 * lecturas: las tablas son de solo anexar (Principio II, ADR-024) y usan la transacción abierta si la
 * hay (ADR-011). «Vigente» = no existe fila en `subsanacion` con su id.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ObservacionYaVigenteError } from '../../../shared/errores.js';
import { Observacion } from '../domain/observacion.js';
import type {
  ObservacionConSubsanacion,
  RepositorioObservaciones,
} from '../domain/observacion.repository.js';

interface FilaObservacion {
  id: string;
  expediente_id: string;
  expediente_codigo: string;
  numero: number;
  motivo: string;
  area_id: string;
  area_nombre: string;
  responsable_id: string;
  responsable_rol: string;
  envio_id: string | null;
  clave_idempotencia: string;
  registrada_en: Date;
}

interface FilaConSubsanacion extends FilaObservacion {
  subsanacion_id: string | null;
  recibida_en: Date | null;
}

const aObservacion = (f: FilaObservacion): Observacion =>
  Observacion.reconstruir({
    id: f.id,
    expedienteId: f.expediente_id,
    expedienteCodigo: f.expediente_codigo,
    numero: f.numero,
    motivo: f.motivo,
    areaId: f.area_id,
    areaNombre: f.area_nombre,
    responsableId: f.responsable_id,
    responsableRol: f.responsable_rol,
    envioId: f.envio_id,
    claveIdempotencia: f.clave_idempotencia,
    registradaEn: f.registrada_en,
  });

const UNICO = '23505';
const DISPARADOR = 'P0001';

/** El disparador (ADR-024) y la UNIQUE (expediente_id, numero) son la defensa si falla el bloqueo. */
function esConflictoDeVigente(error: unknown): boolean {
  const e = error as { code?: string; constraint?: string; message?: string };
  if (e.code === UNICO) return e.constraint === 'observacion_expediente_numero';
  return e.code === DISPARADOR && (e.message ?? '').startsWith('OBSERVACION_YA_VIGENTE');
}

export class PostgresObservacionRepository implements RepositorioObservaciones {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async buscarPorClave(responsableId: string, clave: string): Promise<Observacion | null> {
    const { rows } = await this.db.query<FilaObservacion>(
      `SELECT * FROM observaciones.observacion
        WHERE responsable_id = $1 AND clave_idempotencia = $2`,
      [responsableId, clave],
    );
    return rows[0] ? aObservacion(rows[0]) : null;
  }

  async vigenteDe(expedienteId: string): Promise<Observacion | null> {
    const { rows } = await this.db.query<FilaObservacion>(
      `SELECT o.* FROM observaciones.observacion o
        WHERE o.expediente_id = $1
          AND NOT EXISTS (SELECT 1 FROM observaciones.subsanacion s WHERE s.observacion_id = o.id)
        ORDER BY o.numero DESC LIMIT 1`,
      [expedienteId],
    );
    return rows[0] ? aObservacion(rows[0]) : null;
  }

  async siguienteNumero(expedienteId: string): Promise<number> {
    const { rows } = await this.db.query<{ siguiente: number }>(
      `SELECT COALESCE(MAX(numero), 0) + 1 AS siguiente
         FROM observaciones.observacion WHERE expediente_id = $1`,
      [expedienteId],
    );
    return Number(rows[0]?.siguiente ?? 1);
  }

  async insertar(o: Observacion): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO observaciones.observacion
           (id, expediente_id, expediente_codigo, numero, motivo, area_id, area_nombre,
            responsable_id, responsable_rol, envio_id, clave_idempotencia, registrada_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          o.id,
          o.expedienteId,
          o.expedienteCodigo,
          o.numero,
          o.motivo,
          o.areaId,
          o.areaNombre,
          o.responsableId,
          o.responsableRol,
          o.envioId,
          o.claveIdempotencia,
          o.registradaEn,
        ],
      );
    } catch (error) {
      if (esConflictoDeVigente(error)) throw new ObservacionYaVigenteError();
      throw error;
    }
  }

  async deExpediente(expedienteId: string): Promise<ObservacionConSubsanacion[]> {
    const { rows } = await this.db.query<FilaConSubsanacion>(
      `SELECT o.*, s.id AS subsanacion_id, s.recibida_en
         FROM observaciones.observacion o
         LEFT JOIN observaciones.subsanacion s ON s.observacion_id = o.id
        WHERE o.expediente_id = $1
        ORDER BY o.numero DESC`,
      [expedienteId],
    );
    return rows.map((f) => ({
      observacion: aObservacion(f),
      subsanacion:
        f.subsanacion_id !== null && f.recibida_en !== null
          ? { id: f.subsanacion_id, recibidaEn: f.recibida_en }
          : null,
    }));
  }
}
