/** PostgresEnvioRepository (T040; data-model.md › envio.*), con el cliente de la unidad de trabajo. */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { Envio, type CausaFallo, type EstadoEnvio } from '../domain/envio.js';
import type { RepositorioEnvios } from '../domain/envio.repository.js';
import type { PlantillaCorreo, TipoReferencia } from '../domain/mensaje-correo.js';

interface FilaEnvio {
  id: string;
  plantilla: PlantillaCorreo;
  destinatario: string;
  referencia_tipo: TipoReferencia;
  referencia_id: string;
  referencia_etiqueta: string;
  estado: EstadoEnvio;
  intentos: number;
  ultimo_error: string | null;
  contenido_cifrado: Buffer | null;
  ultima_causa: CausaFallo | null;
  incluye_clave: boolean;
  reenvio_de: string | null;
  creado_en: Date;
  enviado_en: Date | null;
  fallido_en: Date | null;
}

const aEnvio = (f: FilaEnvio) =>
  Envio.desdeDatos({
    id: f.id,
    plantilla: f.plantilla,
    destinatario: f.destinatario,
    referencia: { tipo: f.referencia_tipo, id: f.referencia_id, etiqueta: f.referencia_etiqueta },
    estado: f.estado,
    intentos: f.intentos,
    ultimoError: f.ultimo_error,
    contenidoCifrado: f.contenido_cifrado,
    ultimaCausa: f.ultima_causa,
    incluyeClave: f.incluye_clave,
    reenvioDe: f.reenvio_de,
    creadoEn: f.creado_en,
    enviadoEn: f.enviado_en,
    fallidoEn: f.fallido_en,
  });

export class PostgresEnvioRepository implements RepositorioEnvios {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  async crear(e: Envio): Promise<void> {
    await this.db.query(
      `INSERT INTO notificaciones.envio
         (id, plantilla, destinatario, referencia_tipo, referencia_id, referencia_etiqueta, estado,
          intentos, contenido_cifrado, incluye_clave, reenvio_de, creado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        e.id,
        e.plantilla,
        e.destinatario,
        e.referencia.tipo,
        e.referencia.id,
        e.referencia.etiqueta,
        e.estado,
        e.intentos,
        e.contenidoCifrado,
        e.incluyeClave,
        e.reenvioDe,
        e.creadoEn,
      ],
    );
  }

  async obtener(id: string, opciones: { bloquear?: boolean } = {}): Promise<Envio | null> {
    const { rows } = await this.db.query<FilaEnvio>(
      `SELECT * FROM notificaciones.envio WHERE id = $1${opciones.bloquear ? ' FOR UPDATE' : ''}`,
      [id],
    );
    return rows[0] ? aEnvio(rows[0]) : null;
  }

  async guardar(e: Envio): Promise<void> {
    await this.db.query(
      `UPDATE notificaciones.envio
          SET estado = $2, intentos = $3, ultimo_error = $4, ultima_causa = $5,
              contenido_cifrado = $6, enviado_en = $7, fallido_en = $8
        WHERE id = $1`,
      [
        e.id,
        e.estado,
        e.intentos,
        e.ultimoError,
        e.ultimaCausa,
        e.contenidoCifrado,
        e.enviadoEn,
        e.fallidoEn,
      ],
    );
  }

  async deReferencia(tipo: string, id: string): Promise<Envio[]> {
    const { rows } = await this.db.query<FilaEnvio>(
      `SELECT * FROM notificaciones.envio
        WHERE referencia_tipo = $1 AND referencia_id = $2
        ORDER BY creado_en DESC, id DESC`,
      [tipo, id],
    );
    return rows.map(aEnvio);
  }
}
