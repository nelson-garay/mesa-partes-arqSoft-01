/**
 * PostgresAreaRepository (T041, T107): crear, obtener y listar por `area.estado`; leer con FOR
 * SHARE (para asignarla) o FOR UPDATE (para cambiarla), de modo que desactivar un área y
 * asignarla no se crucen (research D6); CONTAR los usuarios activos con asignación vigente y los
 * tipos de trámite activos cuya condición vigente apunta al área, sin devolver quiénes son
 * (FR-020); y actualizar condicionado por `area.version`.
 */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ConflictoVersionError, ReglaNegocioError } from '../../../shared/errores.js';
import { Area, type EstadoArea, type UsoEnAdministracion } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';

interface FilaArea {
  id: string;
  nombre: string;
  estado: EstadoArea;
  version: number;
}

const COLUMNAS = 'id, nombre, estado, version';
const aArea = (f: FilaArea) => new Area(f.id, f.nombre, f.estado, f.version);

const NOMBRE_DUPLICADO = () =>
  new ReglaNegocioError('Ya existe un área con ese nombre.', 'NOMBRE_DUPLICADO');
const esNombreDuplicado = (error: unknown) =>
  (error as { constraint?: string }).constraint === 'area_nombre_unico';

export class PostgresAreaRepository implements RepositorioAreas {
  constructor(private readonly pool: pg.Pool) {}

  async crear(nombre: string): Promise<Area> {
    try {
      const { rows } = await clienteActual(this.pool).query<FilaArea>(
        `INSERT INTO administracion.area (nombre) VALUES ($1) RETURNING ${COLUMNAS}`,
        [nombre],
      );
      return aArea(rows[0]!);
    } catch (error) {
      if (esNombreDuplicado(error)) throw NOMBRE_DUPLICADO();
      throw error;
    }
  }

  async obtener(id: string, opciones: { bloquear?: boolean } = {}): Promise<Area | null> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area WHERE id = $1${
        opciones.bloquear ? ' FOR SHARE' : ''
      }`,
      [id],
    );
    return rows[0] ? aArea(rows[0]) : null;
  }

  async listarActivas(): Promise<Area[]> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area WHERE estado = 'ACTIVA' ORDER BY nombre_normalizado`,
    );
    return rows.map(aArea);
  }

  async primeraCreada(): Promise<Area | null> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area ORDER BY creada_en, id LIMIT 1`,
    );
    return rows[0] ? aArea(rows[0]) : null;
  }

  async listar(estado?: EstadoArea): Promise<Area[]> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area
        WHERE $1::text IS NULL OR estado = $1
        ORDER BY nombre_normalizado`,
      [estado ?? null],
    );
    return rows.map(aArea);
  }

  async obtenerParaModificar(id: string): Promise<Area | null> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area WHERE id = $1 FOR UPDATE`,
      [id],
    );
    return rows[0] ? aArea(rows[0]) : null;
  }

  async contarUso(id: string): Promise<UsoEnAdministracion> {
    const { rows } = await clienteActual(this.pool).query<UsoEnAdministracion>(
      `SELECT
         (SELECT count(*)::int
            FROM administracion.asignacion a
            JOIN administracion.usuario u ON u.id = a.usuario_id
           WHERE a.area_id = $1 AND a.vigente_hasta IS NULL AND u.estado = 'ACTIVO')
           AS "usuariosActivos",
         (SELECT count(*)::int
            FROM administracion.condicion_tipo_tramite c
            JOIN administracion.tipo_tramite t ON t.id = c.tipo_tramite_id
           WHERE c.area_destino_id = $1 AND c.vigente_hasta IS NULL AND t.estado = 'ACTIVO')
           AS "tiposTramiteActivos"`,
      [id],
    );
    return rows[0] ?? { usuariosActivos: 0, tiposTramiteActivos: 0 };
  }

  async actualizar(area: Area): Promise<Area> {
    try {
      const { rows } = await clienteActual(this.pool).query<FilaArea>(
        `UPDATE administracion.area
            SET nombre = $3, estado = $4, version = version + 1, actualizada_en = now()
          WHERE id = $1 AND version = $2
          RETURNING ${COLUMNAS}`,
        [area.id, area.version, area.nombre, area.estado],
      );
      if (!rows[0]) throw new ConflictoVersionError();
      return aArea(rows[0]);
    } catch (error) {
      if (esNombreDuplicado(error)) throw NOMBRE_DUPLICADO();
      throw error;
    }
  }
}
