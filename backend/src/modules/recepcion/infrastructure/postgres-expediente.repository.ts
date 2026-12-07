/**
 * PostgresExpedienteRepository (T054; research D4; data-model.md › expediente.*, administrado.*,
 * documento.*, correlativo.*). Usa el cliente de la unidad de trabajo.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import type { DatosAdministrado } from '../domain/administrado.js';
import type { NuevoDocumento } from '../domain/documento.js';
import type { NuevoExpediente } from '../domain/expediente.js';
import type {
  ExpedienteRegistrado,
  RepositorioExpedientes,
  ResumenExpediente,
} from '../domain/expediente.repository.js';

interface FilaRegistrado {
  id: string;
  codigo: string;
  correlativo: number;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibido_en: Date;
  fecha_presentacion: string;
  registrado_por: string | null;
}

const aRegistrado = (f: FilaRegistrado): ExpedienteRegistrado => ({
  id: f.id,
  codigo: f.codigo,
  correlativo: f.correlativo,
  canal: f.canal,
  recibidoEn: f.recibido_en,
  fechaPresentacion: f.fecha_presentacion,
  registradoPor: f.registrado_por,
});

const COLUMNAS_REGISTRADO = `id, codigo, correlativo, canal, recibido_en,
  to_char(fecha_presentacion, 'YYYY-MM-DD') AS fecha_presentacion, registrado_por`;

export class PostgresExpedienteRepository implements RepositorioExpedientes {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async buscarPorIdempotencia(clave: string): Promise<ExpedienteRegistrado | null> {
    const { rows } = await this.db.query<FilaRegistrado>(
      `SELECT ${COLUMNAS_REGISTRADO} FROM recepcion.expediente WHERE clave_idempotencia = $1`,
      [clave],
    );
    return rows[0] ? aRegistrado(rows[0]) : null;
  }

  async siguienteCorrelativo(anio: number): Promise<number> {
    const { rows } = await this.db.query<{ ultimo: number }>(
      `INSERT INTO recepcion.correlativo (anio, ultimo) VALUES ($1, 1)
       ON CONFLICT (anio) DO UPDATE SET ultimo = recepcion.correlativo.ultimo + 1
       RETURNING ultimo`,
      [anio],
    );
    return rows[0]!.ultimo;
  }

  async insertar(
    e: NuevoExpediente,
    a: DatosAdministrado & { correoVerificado: boolean },
    documentos: NuevoDocumento[],
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO recepcion.expediente
         (id, codigo, anio, correlativo, canal, recibido_en, fecha_presentacion,
          regla_fecha_presentacion, tipo_tramite_id, condicion_tipo_tramite_id, condiciones,
          clase_documento, asunto, sin_voucher, clave_consulta_hash, clave_idempotencia,
          registrado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        e.id,
        e.codigo,
        e.anio,
        e.correlativo,
        e.canal,
        e.recibidoEn,
        e.fechaPresentacion,
        e.reglaFechaPresentacion,
        e.tipoTramiteId,
        e.condicionTipoTramiteId,
        e.condiciones,
        e.claseDocumento,
        e.asunto,
        e.sinVoucher,
        e.claveConsultaHash,
        e.claveIdempotencia,
        e.registradoPor,
      ],
    );
    await this.db.query(
      `INSERT INTO recepcion.administrado
         (expediente_id, tipo_documento, numero_documento, nombres, apellidos, correo,
          correo_verificado, telefono, razon_social, ruc)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        e.id,
        a.tipoDocumento,
        a.numeroDocumento,
        a.nombres,
        a.apellidos,
        a.correo ?? null,
        a.correoVerificado,
        a.telefono ?? null,
        a.razonSocial ?? null,
        a.ruc ?? null,
      ],
    );
    for (const d of documentos) {
      await this.db.query(
        `INSERT INTO recepcion.documento
           (id, expediente_id, clase, nombre_original, tipo_mime, tamano_bytes, sha256, ruta,
            incorporado_en, incorporado_por_tipo, incorporado_por_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          d.id,
          e.id,
          d.clase,
          d.nombreOriginal,
          d.tipoMime,
          d.tamanoBytes,
          d.sha256,
          d.ruta,
          d.incorporadoEn,
          d.incorporadoPorTipo,
          d.incorporadoPorId,
        ],
      );
    }
  }

  async obtenerResumen(codigo: string): Promise<ResumenExpediente | null> {
    const { rows } = await this.db.query<{
      id: string;
      codigo: string;
      canal: 'VIRTUAL' | 'PRESENCIAL';
      recibido_en: Date;
      fecha_presentacion: string;
      tipo_tramite_id: string | null;
      condicion_tipo_tramite_id: string | null;
      area_destino_id: string | null;
      clase_documento: ResumenExpediente['claseDocumento'];
    }>(
      `SELECT id, codigo, canal, recibido_en, to_char(fecha_presentacion, 'YYYY-MM-DD') AS fecha_presentacion,
              tipo_tramite_id, condicion_tipo_tramite_id,
              (condiciones ->> 'areaDestinoId') AS area_destino_id, clase_documento
         FROM recepcion.expediente WHERE codigo = $1`,
      [codigo],
    );
    const f = rows[0];
    return f
      ? {
          id: f.id,
          codigo: f.codigo,
          canal: f.canal,
          recibidoEn: f.recibido_en,
          fechaPresentacion: f.fecha_presentacion,
          tipoTramiteId: f.tipo_tramite_id,
          condicionTipoTramiteId: f.condicion_tipo_tramite_id,
          areaDestinoId: f.area_destino_id,
          claseDocumento: f.clase_documento,
        }
      : null;
  }
}
