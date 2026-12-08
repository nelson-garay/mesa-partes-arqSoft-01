/** PostgresVerificacionRepository (T069; data-model.md › verificacion_correo.*, research D6). */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';
import { VerificacionCorreo } from '../domain/verificacion-correo.js';

interface Fila {
  id: string;
  correo: string;
  codigo_hmac: Buffer;
  creada_en: Date;
  codigo_expira_en: Date;
  intentos: number;
  confirmada_en: Date | null;
  token_hash: Buffer | null;
  token_expira_en: Date | null;
  usada_en: Date | null;
  expediente_id: string | null;
  ip: string;
}

const aVerificacion = (f: Fila) =>
  VerificacionCorreo.desde({
    id: f.id,
    correo: f.correo,
    codigoHmac: f.codigo_hmac,
    creadaEn: f.creada_en,
    codigoExpiraEn: f.codigo_expira_en,
    intentos: f.intentos,
    confirmadaEn: f.confirmada_en,
    tokenHash: f.token_hash,
    tokenExpiraEn: f.token_expira_en,
    usadaEn: f.usada_en,
    expedienteId: f.expediente_id,
    ip: f.ip,
  });

export class PostgresVerificacionRepository implements RepositorioVerificaciones {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async crear(v: VerificacionCorreo): Promise<void> {
    const d = v.datos;
    await this.db.query(
      `INSERT INTO recepcion.verificacion_correo
         (id, correo, codigo_hmac, creada_en, codigo_expira_en, intentos, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [d.id, d.correo, d.codigoHmac, d.creadaEn, d.codigoExpiraEn, d.intentos, d.ip],
    );
  }

  async obtenerParaActualizar(id: string): Promise<VerificacionCorreo | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { rows } = await this.db.query<Fila>(
      'SELECT * FROM recepcion.verificacion_correo WHERE id = $1 FOR UPDATE',
      [id],
    );
    return rows[0] ? aVerificacion(rows[0]) : null;
  }

  async guardar(v: VerificacionCorreo): Promise<void> {
    const d = v.datos;
    await this.db.query(
      `UPDATE recepcion.verificacion_correo
          SET intentos = $2, confirmada_en = $3, token_hash = $4, token_expira_en = $5
        WHERE id = $1`,
      [d.id, d.intentos, d.confirmadaEn, d.tokenHash, d.tokenExpiraEn],
    );
  }

  async fechasDelCorreoDesde(correo: string, desde: Date): Promise<Date[]> {
    // Serializa a quienes piden código para el mismo correo hasta el final de su transacción:
    // el conteo y el INSERT no se pisan (límite exacto, FR-022).
    await this.db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 2002))', [correo]);
    const { rows } = await this.db.query<{ creada_en: Date }>(
      `SELECT creada_en FROM recepcion.verificacion_correo
        WHERE correo = $1 AND creada_en >= $2 ORDER BY creada_en`,
      [correo, desde],
    );
    return rows.map((r) => r.creada_en);
  }

  async buscarPorTokenHash(tokenHash: Buffer): Promise<VerificacionCorreo | null> {
    const { rows } = await this.db.query<Fila>(
      'SELECT * FROM recepcion.verificacion_correo WHERE token_hash = $1',
      [tokenHash],
    );
    return rows[0] ? aVerificacion(rows[0]) : null;
  }

  async bloquearPorTokenHash(tokenHash: Buffer): Promise<VerificacionCorreo | null> {
    const { rows } = await this.db.query<Fila>(
      'SELECT * FROM recepcion.verificacion_correo WHERE token_hash = $1 FOR UPDATE',
      [tokenHash],
    );
    return rows[0] ? aVerificacion(rows[0]) : null;
  }

  async consumirToken(id: string, usadaEn: Date): Promise<void> {
    await this.db.query(
      'UPDATE recepcion.verificacion_correo SET usada_en = $2 WHERE id = $1 AND usada_en IS NULL',
      [id, usadaEn],
    );
  }

  async anotarExpediente(id: string, expedienteId: string): Promise<void> {
    await this.db.query(
      'UPDATE recepcion.verificacion_correo SET expediente_id = $2 WHERE id = $1',
      [id, expedienteId],
    );
  }

  async borrarVencidas(antes: Date): Promise<number> {
    // Vence cuando pasa lo último que la hace útil: el código, o el token si se confirmó.
    const r = await this.db.query(
      `DELETE FROM recepcion.verificacion_correo
        WHERE GREATEST(codigo_expira_en, COALESCE(token_expira_en, codigo_expira_en)) < $1`,
      [antes],
    );
    return r.rowCount ?? 0;
  }
}
