/**
 * Entidad TipoTramite (T118; data-model.md › tipo_tramite.nombre, tipo_tramite.estado,
 * tipo_tramite.version) con su condición vigente. Renombrar no crea una versión de condiciones;
 * cambiar las condiciones sí (FR-023). Es ofrecible solo si está activo y su área destino
 * también (FR-025).
 */
import { DatosInvalidosError, ReglaNegocioError } from '../../../shared/errores.js';
import type { Area } from './area.js';
import type {
  CondicionesTipoTramite,
  NuevaVersionCondiciones,
  NuevasCondiciones,
} from './condiciones-tipo-tramite.js';

export type EstadoTipoTramite = 'ACTIVO' | 'DESACTIVADO';

/** Datos para insertar un tipo nuevo con su versión 1 de condiciones. */
export interface NuevoTipoTramite {
  nombre: string;
  condiciones: NuevasCondiciones & { vigenteDesde: Date; registradaPor: string };
}

export class TipoTramite {
  constructor(
    readonly id: string,
    readonly nombre: string,
    readonly estado: EstadoTipoTramite,
    readonly version: number,
    readonly condicionVigente: CondicionesTipoTramite,
  ) {}

  get activo(): boolean {
    return this.estado === 'ACTIVO';
  }

  /** Recorta y exige de 3 a 200 caracteres (data-model.md › tipo_tramite.nombre). */
  static validarNombre(nombre: string): string {
    const limpio = nombre.trim();
    const largo = [...limpio].length;
    if (largo < 3 || largo > 200) {
      throw new DatosInvalidosError(
        'nombre',
        'El nombre del tipo de trámite debe tener de 3 a 200 caracteres.',
      );
    }
    return limpio;
  }

  static nuevo(
    nombre: string,
    condiciones: NuevasCondiciones,
    contexto: { desde: Date; registradaPor: string },
  ): NuevoTipoTramite {
    return {
      nombre: TipoTramite.validarNombre(nombre),
      condiciones: {
        ...condiciones,
        vigenteDesde: contexto.desde,
        registradaPor: contexto.registradaPor,
      },
    };
  }

  private con(cambios: { nombre?: string; estado?: EstadoTipoTramite }): TipoTramite {
    return new TipoTramite(
      this.id,
      cambios.nombre ?? this.nombre,
      cambios.estado ?? this.estado,
      this.version,
      this.condicionVigente,
    );
  }

  renombrar(nombre: string): TipoTramite {
    return this.con({ nombre: TipoTramite.validarNombre(nombre) });
  }

  desactivar(): TipoTramite {
    return this.con({ estado: 'DESACTIVADO' });
  }

  /** No se reactiva un tipo cuya área destino vigente está desactivada (FR-022, FR-025). */
  activar(areaDestino: Area | null): TipoTramite {
    if (!areaDestino?.activa) {
      throw new ReglaNegocioError(
        'No se puede activar: su área destino está desactivada. Cambie primero sus condiciones.',
        'AREA_DESTINO_DESACTIVADA',
      );
    }
    return this.con({ estado: 'ACTIVO' });
  }

  /**
   * Nuevas condiciones desde `desde` (FR-023): la vigente se cierra en ese momento y la nueva
   * lleva el siguiente número de versión. Las mismas condiciones no son una versión nueva.
   */
  cambiarCondiciones(
    nuevas: NuevasCondiciones,
    contexto: { desde: Date; registradaPor: string },
  ): { cerrada: CondicionesTipoTramite; nueva: NuevaVersionCondiciones } {
    if (this.condicionVigente.mismasQue(nuevas)) {
      throw new ReglaNegocioError(
        'Las condiciones indicadas son iguales a las vigentes.',
        'CONDICIONES_SIN_CAMBIOS',
      );
    }
    return {
      cerrada: this.condicionVigente.cerrar(contexto.desde),
      nueva: {
        ...nuevas,
        numeroVersion: this.condicionVigente.numeroVersion + 1,
        vigenteDesde: contexto.desde,
        registradaPor: contexto.registradaPor,
      },
    };
  }

  /** FR-025: activo y con un área destino activa. */
  esOfrecible(areaDestinoActiva: boolean): boolean {
    return this.activo && areaDestinoActiva;
  }
}
