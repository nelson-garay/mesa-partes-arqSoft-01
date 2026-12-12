/**
 * PostgresRespuestaRepository (T025; data-model.md › respuesta.*, documento_respuesta.*). Solo
 * inserciones y lecturas: las tablas son de solo anexar (Principio II) y usan la transacción
 * abierta si la hay (ADR-011).
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import type { DocumentoRespuesta } from '../domain/documento-respuesta.js';
import type {
  RepositorioRespuestas,
  RespuestaConDocumentos,
} from '../domain/respuesta.repository.js';
import { Respuesta } from '../domain/respuesta.js';

interface FilaRespuesta {
  id: string;
  expediente_id: string;
  expediente_codigo: string;
  area_id: string;
  area_nombre: string;
  responsable_id: string;
  responsable_rol: string;
  texto: string;
  corrige_id: string | null;
  envio_id: string | null;
  clave_idempotencia: string;
  registrada_en: Date;
}

interface FilaDocumento {
  id: string;
  respuesta_id: string;
  expediente_id: string;
  nombre_original: string;
  tipo_mime: string;
  tamano_bytes: string | number;
  sha256: Buffer;
  ruta: string;
  incorporado_en: Date;
}

const aRespuesta = (f: FilaRespuesta): Respuesta =>
  Respuesta.reconstruir({
    id: f.id,
    expedienteId: f.expediente_id,
    expedienteCodigo: f.expediente_codigo,
    areaId: f.area_id,
    areaNombre: f.area_nombre,
    responsableId: f.responsable_id,
    responsableRol: f.responsable_rol,
    texto: f.texto,
    corrigeId: f.corrige_id,
    envioId: f.envio_id,
    claveIdempotencia: f.clave_idempotencia,
    registradaEn: f.registrada_en,
  });

const aDocumento = (f: FilaDocumento): DocumentoRespuesta => ({
  id: f.id,
  respuestaId: f.respuesta_id,
  expedienteId: f.expediente_id,
  nombreOriginal: f.nombre_original,
  tipoMime: f.tipo_mime,
  // bigint llega como texto desde pg.
  tamanoBytes: Number(f.tamano_bytes),
  sha256: f.sha256,
  ruta: f.ruta,
  incorporadoEn: f.incorporado_en,
});

export class PostgresRespuestaRepository implements RepositorioRespuestas {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async buscarPorClave(
    responsableId: string,
    clave: string,
  ): Promise<RespuestaConDocumentos | null> {
    const { rows } = await this.db.query<FilaRespuesta>(
      `SELECT * FROM respuestas.respuesta WHERE responsable_id = $1 AND clave_idempotencia = $2`,
      [responsableId, clave],
    );
    const fila = rows[0];
    if (!fila) return null;
    const { rows: docs } = await this.db.query<FilaDocumento>(
      'SELECT * FROM respuestas.documento_respuesta WHERE respuesta_id = $1 ORDER BY incorporado_en, id',
      [fila.id],
    );
    return { respuesta: aRespuesta(fila), documentos: docs.map(aDocumento) };
  }

  async buscar(id: string): Promise<Respuesta | null> {
    const { rows } = await this.db.query<FilaRespuesta>(
      'SELECT * FROM respuestas.respuesta WHERE id = $1',
      [id],
    );
    return rows[0] ? aRespuesta(rows[0]) : null;
  }

  async insertar(r: Respuesta): Promise<void> {
    await this.db.query(
      `INSERT INTO respuestas.respuesta
         (id, expediente_id, expediente_codigo, area_id, area_nombre, responsable_id,
          responsable_rol, texto, corrige_id, envio_id, clave_idempotencia, registrada_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        r.id,
        r.expedienteId,
        r.expedienteCodigo,
        r.areaId,
        r.areaNombre,
        r.responsableId,
        r.responsableRol,
        r.texto,
        r.corrigeId,
        r.envioId,
        r.claveIdempotencia,
        r.registradaEn,
      ],
    );
  }

  async insertarDocumento(d: DocumentoRespuesta): Promise<void> {
    await this.db.query(
      `INSERT INTO respuestas.documento_respuesta
         (id, respuesta_id, expediente_id, nombre_original, tipo_mime, tamano_bytes, sha256, ruta,
          incorporado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        d.id,
        d.respuestaId,
        d.expedienteId,
        d.nombreOriginal,
        d.tipoMime,
        d.tamanoBytes,
        d.sha256,
        d.ruta,
        d.incorporadoEn,
      ],
    );
  }

  async deExpediente(expedienteId: string): Promise<RespuestaConDocumentos[]> {
    const { rows } = await this.db.query<FilaRespuesta>(
      `SELECT * FROM respuestas.respuesta WHERE expediente_id = $1
        ORDER BY registrada_en DESC, id DESC`,
      [expedienteId],
    );
    if (rows.length === 0) return [];
    const { rows: docs } = await this.db.query<FilaDocumento>(
      `SELECT * FROM respuestas.documento_respuesta WHERE expediente_id = $1
        ORDER BY incorporado_en, id`,
      [expedienteId],
    );
    return rows.map((f) => ({
      respuesta: aRespuesta(f),
      documentos: docs.filter((d) => d.respuesta_id === f.id).map(aDocumento),
    }));
  }

  async documento(
    expedienteId: string,
    respuestaId: string,
    documentoId: string,
  ): Promise<DocumentoRespuesta | null> {
    const { rows } = await this.db.query<FilaDocumento>(
      `SELECT * FROM respuestas.documento_respuesta
        WHERE id = $1 AND respuesta_id = $2 AND expediente_id = $3`,
      [documentoId, respuestaId, expedienteId],
    );
    return rows[0] ? aDocumento(rows[0]) : null;
  }
}
