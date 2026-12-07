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
  ExpedienteCompleto,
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

  async obtenerCompleto(id: string): Promise<ExpedienteCompleto | null> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    const { rows } = await this.db.query<{
      id: string;
      codigo: string;
      canal: 'VIRTUAL' | 'PRESENCIAL';
      recibido_en: Date;
      fecha_presentacion: string;
      tipo_tramite_id: string | null;
      condicion_tipo_tramite_id: string | null;
      condiciones: ExpedienteCompleto['condiciones'];
      clase_documento: ExpedienteCompleto['claseDocumento'];
      asunto: string | null;
      sin_voucher: boolean;
      clave_consulta_hash: string;
      tipo_documento: 'DNI' | 'CE' | 'PASAPORTE';
      numero_documento: string;
      nombres: string;
      apellidos: string;
      razon_social: string | null;
      ruc: string | null;
    }>(
      `SELECT e.id, e.codigo, e.canal, e.recibido_en,
              to_char(e.fecha_presentacion, 'YYYY-MM-DD') AS fecha_presentacion,
              e.tipo_tramite_id, e.condicion_tipo_tramite_id, e.condiciones, e.clase_documento,
              e.asunto, e.sin_voucher, e.clave_consulta_hash,
              a.tipo_documento, a.numero_documento, a.nombres, a.apellidos, a.razon_social, a.ruc
         FROM recepcion.expediente e
         JOIN recepcion.administrado a ON a.expediente_id = e.id
        WHERE e.id = $1`,
      [id],
    );
    const f = rows[0];
    if (!f) return null;
    const { rows: docs } = await this.db.query<{
      id: string;
      clase: ExpedienteCompleto['documentos'][number]['clase'];
      nombre_original: string;
      tipo_mime: ExpedienteCompleto['documentos'][number]['tipoMime'];
      tamano_bytes: number;
      sha256: Buffer;
      incorporado_en: Date;
    }>(
      `SELECT id, clase, nombre_original, tipo_mime, tamano_bytes, sha256, incorporado_en
         FROM recepcion.documento WHERE expediente_id = $1 ORDER BY incorporado_en, id`,
      [id],
    );
    return {
      id: f.id,
      codigo: f.codigo,
      canal: f.canal,
      recibidoEn: f.recibido_en,
      fechaPresentacion: f.fecha_presentacion,
      tipoTramiteId: f.tipo_tramite_id,
      condicionTipoTramiteId: f.condicion_tipo_tramite_id,
      condiciones: f.condiciones,
      claseDocumento: f.clase_documento,
      asunto: f.asunto,
      sinVoucher: f.sin_voucher,
      claveConsultaHash: f.clave_consulta_hash,
      administrado: {
        tipoDocumento: f.tipo_documento,
        numeroDocumento: f.numero_documento,
        nombres: f.nombres,
        apellidos: f.apellidos,
        ...(f.razon_social ? { razonSocial: f.razon_social, ruc: f.ruc! } : {}),
      },
      documentos: docs.map((d) => ({
        id: d.id,
        clase: d.clase,
        nombreOriginal: d.nombre_original,
        tipoMime: d.tipo_mime,
        tamanoBytes: d.tamano_bytes,
        sha256: d.sha256,
        incorporadoEn: d.incorporado_en,
      })),
    };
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
