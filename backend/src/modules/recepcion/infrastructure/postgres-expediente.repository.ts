/**
 * PostgresExpedienteRepository (T054; research D4; data-model.md › expediente.*, administrado.*,
 * documento.*, correlativo.*). Usa el cliente de la unidad de trabajo.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ExpedienteArchivadoError, ExpedienteYaDerivadoError } from '../../../shared/errores.js';
import type { DatosAdministrado } from '../domain/administrado.js';
import type { NuevoDocumento } from '../domain/documento.js';
import type { NuevoExpediente } from '../domain/expediente.js';
import type {
  DocumentoGuardado,
  ExpedienteCompleto,
  ExpedienteRegistrado,
  FiltrosBandeja,
  ItemBandeja,
  RepositorioExpedientes,
  ResumenExpediente,
  ResumenParaBandeja,
} from '../domain/expediente.repository.js';

/** Una página de bandeja tiene como máximo 50 filas (research D7). */
const MAXIMO_POR_LOTE = 50;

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
      correo: string | null;
      correo_verificado: boolean;
      telefono: string | null;
      revisado_en: Date | null;
      revisado_por: string | null;
      derivado_en: Date | null;
      archivado_en: Date | null;
    }>(
      `SELECT e.id, e.codigo, e.canal, e.recibido_en,
              to_char(e.fecha_presentacion, 'YYYY-MM-DD') AS fecha_presentacion,
              e.tipo_tramite_id, e.condicion_tipo_tramite_id, e.condiciones, e.clase_documento,
              e.asunto, e.sin_voucher, e.clave_consulta_hash,
              a.tipo_documento, a.numero_documento, a.nombres, a.apellidos, a.razon_social, a.ruc,
              a.correo, a.correo_verificado, a.telefono, e.revisado_en, e.revisado_por,
              e.derivado_en, e.archivado_en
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
        ...(f.correo ? { correo: f.correo } : {}),
        correoVerificado: f.correo_verificado,
        ...(f.telefono ? { telefono: f.telefono } : {}),
      },
      revisadoEn: f.revisado_en,
      revisadoPor: f.revisado_por,
      derivadoEn: f.derivado_en,
      archivadoEn: f.archivado_en,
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

  async buscarBandeja(f: FiltrosBandeja): Promise<{ elementos: ItemBandeja[]; total: number }> {
    const condiciones = ['true'];
    const params: unknown[] = [];
    const agregar = (sql: string, valor: unknown) => {
      params.push(valor);
      condiciones.push(sql.replace('?', `$${params.length}`));
    };
    if (f.canal !== 'TODOS') agregar('e.canal = ?', f.canal);
    // «Por derivar» (FR-012): lo archivado antes de derivarse ya no está por derivar (005, FR-021).
    if (f.derivacion === 'PENDIENTE') {
      condiciones.push('e.derivado_en IS NULL', 'e.archivado_en IS NULL');
    }
    if (f.derivacion === 'DERIVADO') condiciones.push('e.derivado_en IS NOT NULL');
    if (f.revision === 'PENDIENTE') condiciones.push('e.revisado_en IS NULL');
    if (f.revision === 'REVISADO') condiciones.push('e.revisado_en IS NOT NULL');
    // La fecha de recepción es la de Lima: un ingreso de las 23:30 no pasa al día siguiente.
    if (f.desde) agregar("(e.recibido_en AT TIME ZONE 'America/Lima')::date >= ?::date", f.desde);
    if (f.hasta) agregar("(e.recibido_en AT TIME ZONE 'America/Lima')::date <= ?::date", f.hasta);
    if (f.tipoTramiteId) agregar('e.tipo_tramite_id = ?::uuid', f.tipoTramiteId);
    if (f.codigo) agregar('position(upper(?) in e.codigo) > 0', f.codigo.trim());
    const donde = condiciones.join(' AND ');
    const { rows: conteo } = await this.db.query<{ total: string }>(
      `SELECT count(*) AS total FROM recepcion.expediente e WHERE ${donde}`,
      params,
    );
    const { rows } = await this.db.query<{
      id: string;
      codigo: string;
      canal: 'VIRTUAL' | 'PRESENCIAL';
      recibido_en: Date;
      tipo_tramite: string | null;
      clase_documento: ItemBandeja['claseDocumento'];
      nombres: string;
      apellidos: string;
      revisado: boolean;
      derivado: boolean;
    }>(
      `SELECT e.id, e.codigo, e.canal, e.recibido_en, (e.condiciones ->> 'nombreTipo') AS tipo_tramite,
              e.clase_documento, a.nombres, a.apellidos, (e.revisado_en IS NOT NULL) AS revisado,
              (e.derivado_en IS NOT NULL) AS derivado
         FROM recepcion.expediente e
         JOIN recepcion.administrado a ON a.expediente_id = e.id
        WHERE ${donde}
        ORDER BY e.recibido_en ASC, e.id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, f.tamano, (f.pagina - 1) * f.tamano],
    );
    return {
      total: Number(conteo[0]!.total),
      elementos: rows.map((r) => ({
        id: r.id,
        codigo: r.codigo,
        canal: r.canal,
        recibidoEn: r.recibido_en,
        tipoTramite: r.tipo_tramite,
        claseDocumento: r.clase_documento,
        administrado: `${r.nombres} ${r.apellidos}`,
        revisado: r.revisado,
        derivado: r.derivado,
      })),
    };
  }

  async marcarRevisado(id: string, usuarioId: string, en: Date): Promise<void> {
    await this.db.query(
      `UPDATE recepcion.expediente SET revisado_en = $2, revisado_por = $3
        WHERE id = $1 AND canal = 'VIRTUAL' AND revisado_en IS NULL`,
      [id, en, usuarioId],
    );
  }

  async obtenerDocumento(
    expedienteId: string,
    documentoId: string,
  ): Promise<DocumentoGuardado | null> {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(expedienteId) || !uuid.test(documentoId)) return null;
    const { rows } = await this.db.query<{
      id: string;
      expediente_id: string;
      codigo: string;
      clase: DocumentoGuardado['clase'];
      nombre_original: string;
      tipo_mime: DocumentoGuardado['tipoMime'];
      sha256: Buffer;
      ruta: string;
      derivado_en: Date | null;
    }>(
      `SELECT d.id, d.expediente_id, e.codigo, d.clase, d.nombre_original, d.tipo_mime, d.sha256,
              d.ruta, e.derivado_en
         FROM recepcion.documento d JOIN recepcion.expediente e ON e.id = d.expediente_id
        WHERE d.id = $1 AND d.expediente_id = $2`,
      [documentoId, expedienteId],
    );
    const r = rows[0];
    return r
      ? {
          id: r.id,
          expedienteId: r.expediente_id,
          expedienteCodigo: r.codigo,
          clase: r.clase,
          nombreOriginal: r.nombre_original,
          tipoMime: r.tipo_mime,
          sha256: r.sha256,
          ruta: r.ruta,
          derivadoEn: r.derivado_en,
        }
      : null;
  }

  async todosLosDocumentos(): Promise<Array<{ id: string; ruta: string; sha256: Buffer }>> {
    const { rows } = await this.db.query<{ id: string; ruta: string; sha256: Buffer }>(
      'SELECT id, ruta, sha256 FROM recepcion.documento ORDER BY incorporado_en, id',
    );
    return rows;
  }

  async localizarPorCodigo(codigo: string) {
    const { rows } = await this.db.query<{
      id: string;
      codigo: string;
      clave_consulta_hash: string;
      recibido_en: Date;
      tipo_tramite: string | null;
    }>(
      `SELECT id, codigo, clave_consulta_hash, recibido_en,
              (condiciones ->> 'nombreTipo') AS tipo_tramite
         FROM recepcion.expediente WHERE codigo = $1`,
      [codigo],
    );
    const f = rows[0];
    return f
      ? {
          id: f.id,
          codigo: f.codigo,
          claveHash: f.clave_consulta_hash,
          recibidoEn: f.recibido_en,
          tipoTramite: f.tipo_tramite,
        }
      : null;
  }

  obtenerResumen(codigo: string): Promise<ResumenExpediente | null> {
    return this.resumenDonde('codigo = $1', codigo);
  }

  async obtenerResumenPorId(id: string): Promise<ResumenExpediente | null> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    return this.resumenDonde('id = $1', id);
  }

  async marcarDerivado(id: string, usuarioId: string, en: Date): Promise<void> {
    const { rowCount } = await this.db.query(
      `UPDATE recepcion.expediente SET derivado_en = $2, derivado_por = $3
        WHERE id = $1 AND derivado_en IS NULL`,
      [id, en, usuarioId],
    );
    if (rowCount === 0) throw new ExpedienteYaDerivadoError();
  }

  async marcarArchivado(id: string, usuarioId: string, en: Date): Promise<void> {
    const { rowCount } = await this.db.query(
      `UPDATE recepcion.expediente SET archivado_en = $2, archivado_por = $3
        WHERE id = $1 AND archivado_en IS NULL`,
      [id, en, usuarioId],
    );
    if (rowCount === 0) throw new ExpedienteArchivadoError();
  }

  async resumenesPorIds(ids: string[]): Promise<Map<string, ResumenParaBandeja>> {
    if (ids.length === 0) return new Map();
    if (ids.length > MAXIMO_POR_LOTE) {
      throw new Error(`resumenesPorIds admite hasta ${MAXIMO_POR_LOTE} ids`);
    }
    const { rows } = await this.db.query<{
      id: string;
      tipo_tramite: string | null;
      clase_documento: ResumenParaBandeja['claseDocumento'];
      administrado: string;
    }>(
      `SELECT e.id, (e.condiciones ->> 'nombreTipo') AS tipo_tramite, e.clase_documento,
              coalesce(a.razon_social, a.nombres || ' ' || a.apellidos) AS administrado
         FROM recepcion.expediente e
         JOIN recepcion.administrado a ON a.expediente_id = e.id
        WHERE e.id = ANY($1::uuid[])`,
      [ids],
    );
    return new Map(
      rows.map((r) => [
        r.id,
        {
          administrado: r.administrado,
          tipoTramite: r.tipo_tramite,
          claseDocumento: r.clase_documento,
        },
      ]),
    );
  }

  private async resumenDonde(
    condicion: 'codigo = $1' | 'id = $1',
    valor: string,
  ): Promise<ResumenExpediente | null> {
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
      revisado_en: Date | null;
      derivado_en: Date | null;
    }>(
      `SELECT id, codigo, canal, recibido_en, to_char(fecha_presentacion, 'YYYY-MM-DD') AS fecha_presentacion,
              tipo_tramite_id, condicion_tipo_tramite_id,
              (condiciones ->> 'areaDestinoId') AS area_destino_id, clase_documento,
              revisado_en, derivado_en
         FROM recepcion.expediente WHERE ${condicion}`,
      [valor],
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
          revisadoEn: f.revisado_en,
          derivadoEn: f.derivado_en,
        }
      : null;
  }
}
