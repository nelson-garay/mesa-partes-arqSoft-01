/**
 * CrearAreaUseCase (T108; FR-017, FR-018, H4-E1, H4-E2). Registra un área activa sin cambiar
 * código (AC07) y AREA_CREADA. Un nombre repetido, sin distinguir mayúsculas, tildes ni espacios
 * extremos, lo rechaza la base de datos (`area.nombre_normalizado` UNIQUE).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { Area } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface DependenciasAreas {
  areas: RepositorioAreas;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
}

export interface CrearAreaCommand {
  nombre: string;
}

export class CrearAreaUseCase {
  constructor(private readonly d: DependenciasAreas) {}

  async ejecutar(cmd: CrearAreaCommand): Promise<Area> {
    const nombre = Area.validarNombre(cmd.nombre);
    return this.d.uow.ejecutar(async () => {
      const area = await this.d.areas.crear(nombre);
      await this.d.historial.registrar({
        accion: 'AREA_CREADA',
        entidad: { tipo: 'AREA', id: area.id, etiqueta: area.nombre },
        detalle: { nuevo: { nombre: area.nombre, estado: area.estado } },
      });
      return area;
    });
  }
}
