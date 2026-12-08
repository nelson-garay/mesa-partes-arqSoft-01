/**
 * PostgresTipoTramiteRepository (T119; research D7): crea el tipo con su versión 1, cierra la
 * versión vigente e inserta la nueva (la restricción `condicion_sin_superposicion` impide que se
 * superpongan), lee las condiciones vigentes en una fecha (SC-008), los ofrecibles (FR-025) y el
 * listado filtrable por estado y por el área destino de la condición vigente (FR-020), y actualiza
 * condicionado por `tipo_tramite.version`.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ConflictoVersionError, ReglaNegocioError } from '../../../shared/errores.js';
import {
  CondicionesTipoTramite,
  type NuevaVersionCondiciones,
} from '../domain/condiciones-tipo-tramite.js';
import {
  TipoTramite,
  type EstadoTipoTramite,
  type NuevoTipoTramite,
} from '../domain/tipo-tramite.js';
import type {
  FiltrosTiposTramite,
  RepositorioTiposTramite,
} from '../domain/tipo-tramite.repository.js';

interface FilaCondicion {
  c_id: string;
  tipo_tramite_id: string;
  numero_version: number;
  requisitos: string[];
  costo: string;
  plazo_dias_habiles: number;
  area_destino_id: string;
  area_nombre: string;
  vigente_desde: Date;
  vigente_hasta: Date | null;
  registrada_por: string;
}

interface FilaTipo extends FilaCondicion {
  id: string;
  nombre: string;
  estado: EstadoTipoTramite;
  version: number;
}

const COLUMNAS_CONDICION = `
  c.id AS c_id, c.tipo_tramite_id, c.numero_version, c.requisitos, c.costo::text AS costo,
  c.plazo_dias_habiles, c.area_destino_id, a.nombre AS area_nombre, c.vigente_desde,
  c.vigente_hasta, c.registrada_por`;

/** El tipo con su condición vigente y el nombre actual de su área destino. */
const SELECCION_TIPO = `
  SELECT t.id, t.nombre, t.estado, t.version, ${COLUMNAS_CONDICION}
    FROM administracion.tipo_tramite t
    JOIN administracion.condicion_tipo_tramite c
      ON c.tipo_tramite_id = t.id AND c.vigente_hasta IS NULL
    JOIN administracion.area a ON a.id = c.area_destino_id`;

const SELECCION_CONDICION = `
  SELECT ${COLUMNAS_CONDICION}
    FROM administracion.condicion_tipo_tramite c
    JOIN administracion.area a ON a.id = c.area_destino_id`;

function aCondiciones(f: FilaCondicion): CondicionesTipoTramite {
  return new CondicionesTipoTramite({
    id: f.c_id,
    tipoTramiteId: f.tipo_tramite_id,
    numeroVersion: f.numero_version,
    requisitos: f.requisitos,
    costo: f.costo,
    plazoDiasHabiles: f.plazo_dias_habiles,
    areaDestinoId: f.area_destino_id,
    areaDestinoNombre: f.area_nombre,
    vigenteDesde: f.vigente_desde,
    vigenteHasta: f.vigente_hasta,
    registradaPor: f.registrada_por,
  });
}

const aTipo = (f: FilaTipo) =>
  new TipoTramite(f.id, f.nombre, f.estado, f.version, aCondiciones(f));

const NOMBRE_DUPLICADO = () =>
  new ReglaNegocioError('Ya existe un tipo de trámite con ese nombre.', 'NOMBRE_DUPLICADO');
const esNombreDuplicado = (error: unknown) =>
  (error as { constraint?: string }).constraint === 'tipo_tramite_nombre_unico';

export class PostgresTipoTramiteRepository implements RepositorioTiposTramite {
  constructor(private readonly pool: pg.Pool) {}

  private get db() {
    return clienteActual(this.pool);
  }

  private async insertarCondiciones(tipoId: string, c: NuevaVersionCondiciones): Promise<void> {
    await this.db.query(
      `INSERT INTO administracion.condicion_tipo_tramite
         (tipo_tramite_id, numero_version, requisitos, costo, plazo_dias_habiles, area_destino_id,
          vigente_desde, registrada_por)
       VALUES ($1, $2, $3::jsonb, $4::numeric, $5, $6, $7, $8)`,
      [
        tipoId,
        c.numeroVersion,
        JSON.stringify(c.requisitos),
        c.costo,
        c.plazoDiasHabiles,
        c.areaDestinoId,
        c.vigenteDesde,
        c.registradaPor,
      ],
    );
  }

  async crear(nuevo: NuevoTipoTramite): Promise<TipoTramite> {
    let id: string;
    try {
      const { rows } = await this.db.query<{ id: string }>(
        'INSERT INTO administracion.tipo_tramite (nombre) VALUES ($1) RETURNING id',
        [nuevo.nombre],
      );
      id = rows[0]!.id;
    } catch (error) {
      if (esNombreDuplicado(error)) throw NOMBRE_DUPLICADO();
      throw error;
    }
    await this.insertarCondiciones(id, { ...nuevo.condiciones, numeroVersion: 1 });
    const creado = await this.obtener(id);
    if (!creado) throw new Error('No se pudo leer el tipo de trámite recién creado');
    return creado;
  }

  async obtener(id: string, opciones: { bloquear?: boolean } = {}): Promise<TipoTramite | null> {
    const { rows } = await this.db.query<FilaTipo>(
      `${SELECCION_TIPO} WHERE t.id = $1${opciones.bloquear ? ' FOR UPDATE OF t' : ''}`,
      [id],
    );
    return rows[0] ? aTipo(rows[0]) : null;
  }

  async listar(filtros: FiltrosTiposTramite): Promise<TipoTramite[]> {
    const { rows } = await this.db.query<FilaTipo>(
      `${SELECCION_TIPO}
        WHERE ($1::text IS NULL OR t.estado = $1)
          AND ($2::uuid IS NULL OR c.area_destino_id = $2)
        ORDER BY t.nombre_normalizado`,
      [filtros.estado ?? null, filtros.areaDestinoId ?? null],
    );
    return rows.map(aTipo);
  }

  async versiones(id: string): Promise<CondicionesTipoTramite[]> {
    const { rows } = await this.db.query<FilaCondicion>(
      `${SELECCION_CONDICION} WHERE c.tipo_tramite_id = $1 ORDER BY c.numero_version DESC`,
      [id],
    );
    return rows.map(aCondiciones);
  }

  async condicionesVigentesEn(id: string, fecha: Date): Promise<CondicionesTipoTramite | null> {
    // Periodo [vigente_desde, vigente_hasta): el mismo de la restricción de exclusión.
    const { rows } = await this.db.query<FilaCondicion>(
      `${SELECCION_CONDICION}
        WHERE c.tipo_tramite_id = $1
          AND tstzrange(c.vigente_desde, c.vigente_hasta) @> $2::timestamptz`,
      [id, fecha],
    );
    return rows[0] ? aCondiciones(rows[0]) : null;
  }

  /**
   * La condición vigente del tipo SOLO si es ofrecible ahora (tipo ACTIVO y área destino ACTIVA,
   * FR-025), con el nombre del tipo. Sin caché y con FOR SHARE sobre el tipo y el área: nadie
   * puede desactivarlos mientras dura la transacción del registro (002, research D4).
   */
  async condicionOfrecible(id: string): Promise<TipoTramite | null> {
    const { rows } = await this.db.query<FilaTipo>(
      `${SELECCION_TIPO}
        WHERE t.id = $1 AND t.estado = 'ACTIVO' AND a.estado = 'ACTIVA'
        FOR SHARE OF t, a`,
      [id],
    );
    return rows[0] ? aTipo(rows[0]) : null;
  }

  async ofrecibles(): Promise<TipoTramite[]> {
    const { rows } = await this.db.query<FilaTipo>(
      `${SELECCION_TIPO}
        WHERE t.estado = 'ACTIVO' AND a.estado = 'ACTIVA'
        ORDER BY t.nombre_normalizado`,
    );
    return rows.map(aTipo);
  }

  async actualizar(tipo: TipoTramite): Promise<TipoTramite> {
    try {
      const { rowCount } = await this.db.query(
        `UPDATE administracion.tipo_tramite
            SET nombre = $3, estado = $4, version = version + 1, actualizado_en = now()
          WHERE id = $1 AND version = $2`,
        [tipo.id, tipo.version, tipo.nombre, tipo.estado],
      );
      if (rowCount === 0) throw new ConflictoVersionError();
    } catch (error) {
      if (esNombreDuplicado(error)) throw NOMBRE_DUPLICADO();
      throw error;
    }
    const actualizado = await this.obtener(tipo.id);
    if (!actualizado) throw new Error('No se pudo leer el tipo de trámite actualizado');
    return actualizado;
  }

  async registrarCondiciones(
    tipoId: string,
    cambio: { cerrada: CondicionesTipoTramite; nueva: NuevaVersionCondiciones },
  ): Promise<void> {
    const { rowCount } = await this.db.query(
      `UPDATE administracion.condicion_tipo_tramite SET vigente_hasta = $2
        WHERE tipo_tramite_id = $1 AND vigente_hasta IS NULL`,
      [tipoId, cambio.cerrada.vigenteHasta],
    );
    if (rowCount !== 1) throw new Error('El tipo no tenía exactamente una versión vigente');
    await this.insertarCondiciones(tipoId, cambio.nueva);
  }
}
