/**
 * Asignación de rol y área en el tiempo (T039; data-model.md › asignacion.area_id,
 * asignacion.vigente_desde, asignacion.vigente_hasta). Todo usuario tiene exactamente un área a la
 * vez, sin excepción (FR-010), y solo se asignan áreas activas (FR-019).
 * T091 (US3) agrega el cambio de asignación.
 */
import { DatosInvalidosError, ReglaNegocioError } from '../../../shared/errores.js';
import type { Area } from './area.js';
import { esRol, type Rol } from './rol.js';

export class Asignacion {
  constructor(
    readonly rol: Rol,
    readonly areaId: string,
    readonly areaNombre: string,
    readonly vigenteDesde: Date,
    readonly vigenteHasta: Date | null,
    readonly registradaPor: string | null,
  ) {}

  static nueva(datos: {
    rol: string;
    area: Area;
    desde: Date;
    registradaPor: string | null;
  }): Asignacion {
    if (!esRol(datos.rol)) {
      throw new DatosInvalidosError('rol', 'El rol no es uno de los cuatro definidos.');
    }
    if (!datos.area.activa) {
      throw new ReglaNegocioError('No se puede asignar un área desactivada.', 'AREA_DESACTIVADA');
    }
    return new Asignacion(
      datos.rol,
      datos.area.id,
      datos.area.nombre,
      datos.desde,
      null,
      datos.registradaPor,
    );
  }
}
