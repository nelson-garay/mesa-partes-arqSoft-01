/**
 * PostgresObservacionRepository (data-model.md › observacion.*, subsanacion.*). Solo inserciones y
 * lecturas: las tablas son de solo anexar (Principio II, ADR-024) y usan la transacción abierta si la
 * hay (ADR-011). «Vigente» = no existe fila en `subsanacion` con su id.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import {
  ObservacionYaVigenteError,
  ReemplazoNoVigenteError,
  SinObservacionVigenteError,
} from '../../../shared/errores.js';
import { Observacion } from '../domain/observacion.js';
import type {
  DocumentoSubsanacion,
  ObservacionConSubsanacion,
  RepositorioObservaciones,
  Subsanacion,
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

interface FilaSubsanacion {
  id: string;
  observacion_id: string;
  expediente_id: string;
  clave_idempotencia: string;
  recibida_en: Date;
}

interface FilaDocumento {
  id: string;
  subsanacion_id: string;
  expediente_id: string;
  orden: number;
  declaracion: DocumentoSubsanacion['accion'];
  clase: DocumentoSubsanacion['clase'];
  reemplaza_documento_id: string | null;
  reemplaza_origen: DocumentoSubsanacion['reemplazaOrigen'];
  nombre_original: string;
  tipo_mime: string;
  tamano_bytes: string | number;
  sha256: Buffer;
  ruta: string;
  incorporado_en: Date;
}

const aDocumento = (f: FilaDocumento): DocumentoSubsanacion => ({
  id: f.id,
  subsanacionId: f.subsanacion_id,
  expedienteId: f.expediente_id,
  orden: Number(f.orden),
  accion: f.declaracion,
  clase: f.clase,
  reemplazaDocumentoId: f.reemplaza_documento_id,
  reemplazaOrigen: f.reemplaza_origen,
  nombreOriginal: f.nombre_original,
  tipoMime: f.tipo_mime,
  tamanoBytes: Number(f.tamano_bytes),
  sha256: f.sha256,
  ruta: f.ruta,
  incorporadoEn: f.incorporado_en,
});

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
    const documentos = await this.documentosDeExpediente(expedienteId);
    return rows.map((f) => ({
      observacion: aObservacion(f),
      subsanacion:
        f.subsanacion_id !== null && f.recibida_en !== null
          ? {
              id: f.subsanacion_id,
              recibidaEn: f.recibida_en,
              documentos: documentos.filter((d) => d.subsanacionId === f.subsanacion_id),
            }
          : null,
    }));
  }

  async buscarSubsanacionPorClave(
    expedienteId: string,
    clave: string,
  ): Promise<Subsanacion | null> {
    const { rows } = await this.db.query<FilaSubsanacion>(
      `SELECT * FROM observaciones.subsanacion
        WHERE expediente_id = $1 AND clave_idempotencia = $2`,
      [expedienteId, clave],
    );
    const f = rows[0];
    return f
      ? {
          id: f.id,
          observacionId: f.observacion_id,
          expedienteId: f.expediente_id,
          claveIdempotencia: f.clave_idempotencia,
          recibidaEn: f.recibida_en,
        }
      : null;
  }

  async insertarSubsanacion(s: Subsanacion): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO observaciones.subsanacion
           (id, observacion_id, expediente_id, clave_idempotencia, recibida_en)
         VALUES ($1, $2, $3, $4, $5)`,
        [s.id, s.observacionId, s.expedienteId, s.claveIdempotencia, s.recibidaEn],
      );
    } catch (error) {
      const e = error as { code?: string; constraint?: string };
      // UNIQUE (observacion_id): otra subsanación ya cerró esta observación (defensa del bloqueo).
      if (e.code === UNICO && e.constraint === 'subsanacion_observacion_id_key') {
        throw new SinObservacionVigenteError();
      }
      throw error;
    }
  }

  async insertarDocumento(d: DocumentoSubsanacion): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO observaciones.documento_subsanacion
           (id, subsanacion_id, expediente_id, orden, declaracion, clase, reemplaza_documento_id,
            reemplaza_origen, nombre_original, tipo_mime, tamano_bytes, sha256, ruta, incorporado_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          d.id,
          d.subsanacionId,
          d.expedienteId,
          d.orden,
          d.accion,
          d.clase,
          d.reemplazaDocumentoId,
          d.reemplazaOrigen,
          d.nombreOriginal,
          d.tipoMime,
          d.tamanoBytes,
          d.sha256,
          d.ruta,
          d.incorporadoEn,
        ],
      );
    } catch (error) {
      const e = error as { code?: string; constraint?: string };
      // Índice único parcial: una versión solo se reemplaza una vez (SC-010).
      if (e.code === UNICO && e.constraint === 'documento_subsanacion_un_reemplazo') {
        throw new ReemplazoNoVigenteError();
      }
      throw error;
    }
  }

  async documentosDeExpediente(expedienteId: string): Promise<DocumentoSubsanacion[]> {
    const { rows } = await this.db.query<FilaDocumento>(
      `SELECT * FROM observaciones.documento_subsanacion
        WHERE expediente_id = $1 ORDER BY incorporado_en, orden, id`,
      [expedienteId],
    );
    return rows.map(aDocumento);
  }

  async documentosDeSubsanacion(subsanacionId: string): Promise<DocumentoSubsanacion[]> {
    const { rows } = await this.db.query<FilaDocumento>(
      `SELECT * FROM observaciones.documento_subsanacion
        WHERE subsanacion_id = $1 ORDER BY orden`,
      [subsanacionId],
    );
    return rows.map(aDocumento);
  }

  async documento(
    expedienteId: string,
    subsanacionId: string,
    documentoId: string,
  ): Promise<DocumentoSubsanacion | null> {
    const { rows } = await this.db.query<FilaDocumento>(
      `SELECT * FROM observaciones.documento_subsanacion
        WHERE id = $1 AND subsanacion_id = $2 AND expediente_id = $3`,
      [documentoId, subsanacionId, expedienteId],
    );
    return rows[0] ? aDocumento(rows[0]) : null;
  }
}
