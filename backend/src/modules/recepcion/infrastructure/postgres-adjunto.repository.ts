/** PostgresAdjuntoRepository (T054; data-model.md › adjunto_temporal.*, research D10). */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import type {
  AdjuntoTemporal,
  DuenoAdjunto,
  RepositorioAdjuntos,
} from '../domain/adjunto.repository.js';

interface FilaAdjunto {
  id: string;
  clase: AdjuntoTemporal['clase'];
  nombre_original: string;
  tipo_mime: AdjuntoTemporal['tipoMime'];
  tamano_bytes: number;
  sha256: Buffer;
  creado_en: Date;
  expira_en: Date;
  usado_en: Date | null;
}

const aAdjunto = (f: FilaAdjunto): AdjuntoTemporal => ({
  id: f.id,
  clase: f.clase,
  nombreOriginal: f.nombre_original,
  tipoMime: f.tipo_mime,
  tamanoBytes: f.tamano_bytes,
  sha256: f.sha256,
  creadoEn: f.creado_en,
  expiraEn: f.expira_en,
  usadoEn: f.usado_en,
});

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PostgresAdjuntoRepository implements RepositorioAdjuntos {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async crear(n: Parameters<RepositorioAdjuntos['crear']>[0]): Promise<AdjuntoTemporal> {
    const { rows } = await this.db.query<FilaAdjunto>(
      `INSERT INTO recepcion.adjunto_temporal
         (id, token_envio_hash, usuario_id, clase, nombre_original, tipo_mime, tamano_bytes, sha256, expira_en)
       VALUES (COALESCE($9::uuid, uuidv7()), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        n.dueno.tipo === 'TOKEN' ? n.dueno.tokenHash : null,
        n.dueno.tipo === 'USUARIO' ? n.dueno.id : null,
        n.clase,
        n.nombreOriginal,
        n.tipoMime,
        n.tamanoBytes,
        n.sha256,
        n.expiraEn,
        n.id ?? null,
      ],
    );
    return aAdjunto(rows[0]!);
  }

  async bloquearDeDueno(dueno: DuenoAdjunto, ids: string[]): Promise<AdjuntoTemporal[]> {
    const validos = ids.filter((id) => FORMATO_UUID.test(id));
    if (validos.length === 0) return [];
    const { rows } = await this.db.query<FilaAdjunto>(
      `SELECT * FROM recepcion.adjunto_temporal
        WHERE id = ANY($1::uuid[])
          AND ${dueno.tipo === 'TOKEN' ? 'token_envio_hash = $2' : 'usuario_id = $2'}
        ORDER BY id
        FOR UPDATE`,
      [validos, dueno.tipo === 'TOKEN' ? dueno.tokenHash : dueno.id],
    );
    return rows.map(aAdjunto);
  }

  async marcarUsados(ids: string[], usadoEn: Date): Promise<void> {
    await this.db.query(
      'UPDATE recepcion.adjunto_temporal SET usado_en = $2 WHERE id = ANY($1::uuid[])',
      [ids, usadoEn],
    );
  }

  async vencidos(ahora: Date, limite: number): Promise<AdjuntoTemporal[]> {
    const { rows } = await this.db.query<FilaAdjunto>(
      `SELECT * FROM recepcion.adjunto_temporal
        WHERE usado_en IS NULL AND expira_en < $1 ORDER BY expira_en LIMIT $2`,
      [ahora, limite],
    );
    return rows.map(aAdjunto);
  }

  async borrar(id: string): Promise<void> {
    await this.db.query('DELETE FROM recepcion.adjunto_temporal WHERE id = $1', [id]);
  }
}
