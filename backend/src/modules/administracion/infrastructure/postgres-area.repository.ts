/** PostgresAreaRepository (T041): crear, obtener y listar activas. T107 (US4) lo amplía. */
import type pg from 'pg';
import { clienteActual } from '../../../shared/db/pool.js';
import { ReglaNegocioError } from '../../../shared/errores.js';
import { Area, type EstadoArea } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';

interface FilaArea {
  id: string;
  nombre: string;
  estado: EstadoArea;
  version: number;
}

const COLUMNAS = 'id, nombre, estado, version';
const aArea = (f: FilaArea) => new Area(f.id, f.nombre, f.estado, f.version);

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
      if ((error as { constraint?: string }).constraint === 'area_nombre_unico') {
        throw new ReglaNegocioError('Ya existe un área con ese nombre.', 'NOMBRE_DUPLICADO');
      }
      throw error;
    }
  }

  async obtener(id: string): Promise<Area | null> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area WHERE id = $1`,
      [id],
    );
    return rows[0] ? aArea(rows[0]) : null;
  }

  async listarActivas(): Promise<Area[]> {
    const { rows } = await clienteActual(this.pool).query<FilaArea>(
      `SELECT ${COLUMNAS} FROM administracion.area WHERE estado = 'ACTIVA' ORDER BY nombre`,
    );
    return rows.map(aArea);
  }
}
