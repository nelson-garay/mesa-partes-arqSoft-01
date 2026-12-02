/**
 * Asignación de rol y área en el tiempo (T039, T091; data-model.md › asignacion.usuario_id,
 * asignacion.rol, asignacion.area_id, asignacion.vigente_desde, asignacion.vigente_hasta,
 * asignacion.registrada_por). Todo usuario tiene exactamente un área a la vez, sin excepción
 * (FR-010), y solo se asignan áreas activas (FR-019). Las asignaciones no se modifican: cambiar
 * el rol o el área cierra la vigente y abre otra (FR-012).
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

  /** Nueva asignación vigente desde `desde`. El área es obligatoria y debe estar activa. */
  static nueva(datos: {
    rol: string;
    area: Area | null;
    desde: Date;
    registradaPor: string | null;
  }): Asignacion {
    if (!esRol(datos.rol)) {
      throw new DatosInvalidosError('rol', 'El rol no es uno de los cuatro definidos.');
    }
    if (!datos.area) {
      throw new DatosInvalidosError('areaId', 'El área es obligatoria y debe existir.');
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

  get vigente(): boolean {
    return this.vigenteHasta === null;
  }

  /** ¿Regía en esa fecha? El periodo es [vigenteDesde, vigenteHasta). */
  vigenteEn(fecha: Date): boolean {
    const t = fecha.getTime();
    return (
      this.vigenteDesde.getTime() <= t &&
      (this.vigenteHasta === null || t < this.vigenteHasta.getTime())
    );
  }

  /** La misma asignación, cerrada en `hasta` (cuando empieza la siguiente). */
  cerrar(hasta: Date): Asignacion {
    if (hasta.getTime() <= this.vigenteDesde.getTime()) {
      throw new ReglaNegocioError(
        'La asignación no puede terminar antes de haber empezado.',
        'ASIGNACION_PERIODO_INVALIDO',
      );
    }
    return new Asignacion(
      this.rol,
      this.areaId,
      this.areaNombre,
      this.vigenteDesde,
      hasta,
      this.registradaPor,
    );
  }

  mismoEncargo(otra: Pick<Asignacion, 'rol' | 'areaId'>): boolean {
    return this.rol === otra.rol && this.areaId === otra.areaId;
  }
}

/** Una asignación del historial con el nombre de usuario de quien la registró (null = SISTEMA). */
export interface AsignacionRegistrada {
  asignacion: Asignacion;
  registradaPorNombreUsuario: string | null;
}
