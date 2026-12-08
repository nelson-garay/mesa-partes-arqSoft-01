/**
 * Entidad Área (T039, T106; data-model.md › area.nombre, area.estado, area.version): crear,
 * renombrar, activar y desactivar. Un área en uso no se desactiva (FR-020): se informa cuántos
 * usuarios activos y cuántos tipos de trámite activos la usan, sin nombres (minimización de
 * datos). Nunca se elimina (FR-031).
 */
import { DatosInvalidosError, ReglaNegocioError } from '../../../shared/errores.js';

export type EstadoArea = 'ACTIVA' | 'DESACTIVADA';

/** Lo que Administración cuenta con sus propias tablas. */
export interface UsoEnAdministracion {
  /** Usuarios activos con su asignación vigente en el área. */
  usuariosActivos: number;
  /** Tipos de trámite activos cuya condición vigente tiene el área como destino. */
  tiposTramiteActivos: number;
}

/** Uso de un área: SOLO cantidades (FR-020; contracts/openapi.yaml › ProblemaAreaEnUso). */
export interface UsoArea extends UsoEnAdministracion {
  /** Derivaciones hacia el área que requieren acción (003, ADR-015, research D16). */
  derivacionesPendientes: number;
}

/** Igual que `administracion.normalizar_nombre`: sin mayúsculas, sin tildes, sin espacios extremos. */
export function normalizarNombre(nombre: string): string {
  return nombre.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
}

const plural = (n: number, singular: string, varios: string) =>
  `${n} ${n === 1 ? singular : varios}`;

export class Area {
  constructor(
    readonly id: string,
    readonly nombre: string,
    readonly estado: EstadoArea,
    readonly version: number,
  ) {}

  get activa(): boolean {
    return this.estado === 'ACTIVA';
  }

  /** Devuelve el nombre sin espacios extremos o lanza DatosInvalidosError (3 a 120 caracteres). */
  static validarNombre(nombre: string): string {
    const limpio = nombre.trim();
    const largo = [...limpio].length;
    if (largo < 3 || largo > 120) {
      throw new DatosInvalidosError(
        'nombre',
        'El nombre del área debe tener de 3 a 120 caracteres.',
      );
    }
    return limpio;
  }

  /** El mismo área con otro nombre (la unicidad la garantiza `area.nombre_normalizado`). */
  renombrar(nombre: string): Area {
    return new Area(this.id, Area.validarNombre(nombre), this.estado, this.version);
  }

  activar(): Area {
    return new Area(this.id, this.nombre, 'ACTIVA', this.version);
  }

  /**
   * Desactiva el área si nadie la usa. `uso` debe contarse con el área bloqueada (FOR UPDATE) en
   * la misma transacción: así nadie la asigna mientras tanto (research D6).
   */
  desactivar(uso: UsoArea): Area {
    const { usuariosActivos, tiposTramiteActivos, derivacionesPendientes } = uso;
    if (usuariosActivos > 0 || tiposTramiteActivos > 0 || derivacionesPendientes > 0) {
      const derivaciones =
        derivacionesPendientes > 0
          ? ` Además, tiene ${plural(
              derivacionesPendientes,
              'derivación pendiente de recibir o atender',
              'derivaciones pendientes de recibir o atender',
            )}: reciba, derive o devuelva primero.`
          : '';
      throw new ReglaNegocioError(
        `No se puede desactivar el área porque está en uso: la usan ${plural(
          usuariosActivos,
          'usuario activo',
          'usuarios activos',
        )} y ${plural(
          tiposTramiteActivos,
          'tipo de trámite activo',
          'tipos de trámite activos',
        )}. Reasígnelos antes de desactivarla.${derivaciones}`,
        'AREA_EN_USO',
        { usuariosActivos, tiposTramiteActivos, derivacionesPendientes },
      );
    }
    return new Area(this.id, this.nombre, 'DESACTIVADA', this.version);
  }
}
