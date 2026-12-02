/**
 * EditarAreaUseCase (T108; FR-017, FR-018, research D6). Renombra el área con bloqueo optimista
 * y registra AREA_EDITADA con el nombre anterior y el nuevo. Los eventos ya registrados
 * conservan el nombre que tenía el área en ese momento (FR-031). Sin cambios, no hace nada.
 */
import { ConflictoVersionError, NoEncontradoError } from '../../../shared/errores.js';
import type { Area } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import type { DependenciasAreas } from './crear-area.use-case.js';

export interface EditarAreaCommand {
  areaId: string;
  /** Versión leída por el administrador (If-Match). */
  version: number;
  nombre: string;
}

/** Lee el área con FOR UPDATE y exige la versión que vio el administrador (412 si cambió). */
export async function areaEnVersion(
  areas: RepositorioAreas,
  id: string,
  version: number,
): Promise<Area> {
  const area = await areas.obtenerParaModificar(id);
  if (!area) throw new NoEncontradoError('El área no existe.');
  if (area.version !== version) throw new ConflictoVersionError();
  return area;
}

export class EditarAreaUseCase {
  constructor(private readonly d: DependenciasAreas) {}

  async ejecutar(cmd: EditarAreaCommand): Promise<Area> {
    return this.d.uow.ejecutar(async () => {
      const area = await areaEnVersion(this.d.areas, cmd.areaId, cmd.version);
      const renombrada = area.renombrar(cmd.nombre);
      if (renombrada.nombre === area.nombre) return area;

      const guardada = await this.d.areas.actualizar(renombrada);
      await this.d.historial.registrar({
        accion: 'AREA_EDITADA',
        entidad: { tipo: 'AREA', id: area.id, etiqueta: guardada.nombre },
        detalle: { anterior: { nombre: area.nombre }, nuevo: { nombre: guardada.nombre } },
      });
      return guardada;
    });
  }
}
