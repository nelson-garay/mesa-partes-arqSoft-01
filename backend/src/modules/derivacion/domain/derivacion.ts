/**
 * Derivación de un expediente a un área (T062; FR-004 a FR-007, data-model.md › derivacion). Sus
 * datos no cambian después de creada: solo se registran su recepción y su cierre (historias 2 a 4).
 */
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
  RecepcionNoConfirmadaError,
} from '../../../shared/errores.js';
import type { EstadoDerivacion } from './estado-derivacion.js';
import { FINALIDADES, type Finalidad } from './finalidad.js';

export const LARGO_MAXIMO_INDICACIONES = 2000;

/** Quién deriva: el área de origen es la suya. */
export interface Responsable {
  id: string;
  rol: string;
  areaId: string;
}

export class Derivacion {
  readonly id!: string;
  readonly operacionId!: string;
  readonly expedienteId!: string;
  readonly expedienteCodigo!: string;
  readonly areaOrigenId!: string;
  readonly areaDestinoId!: string;
  readonly areaSugeridaId!: string | null;
  readonly responsableId!: string;
  readonly responsableRol!: string;
  readonly creadaEn!: Date;
  readonly indicaciones!: string;
  readonly finalidad!: Finalidad;
  readonly esDevolucion!: boolean;
  readonly devuelveId!: string | null;
  readonly derivaDesdeId!: string | null;
  readonly estado!: EstadoDerivacion;
  readonly recibidaEn!: Date | null;
  readonly recibidaPor!: string | null;
  readonly cerradaEn!: Date | null;
  readonly cerradaPor!: string | null;
  readonly cerradaPorDerivacionId!: string | null;

  private constructor(datos: DatosDerivacion) {
    Object.assign(this, datos);
  }

  /** Una derivación ya registrada, tal como se leyó. */
  static desde(datos: DatosDerivacion): Derivacion {
    return new Derivacion(datos);
  }

  static crear(n: {
    id: string;
    operacionId: string;
    expedienteId: string;
    expedienteCodigo: string;
    responsable: Responsable;
    areaDestinoId: string;
    areaSugeridaId?: string | null;
    /** La derivación del área de origen que habilitó esta (historias 3 y 4). */
    derivaDesdeId?: string | null;
    indicaciones: string;
    finalidad: Finalidad;
    creadaEn: Date;
  }): Derivacion {
    const indicaciones = n.indicaciones.trim();
    if (indicaciones.length < 1 || indicaciones.length > LARGO_MAXIMO_INDICACIONES) {
      throw new DatosInvalidosError(
        'indicaciones',
        `Escriba las indicaciones (de 1 a ${LARGO_MAXIMO_INDICACIONES} caracteres).`,
      );
    }
    if (!FINALIDADES.includes(n.finalidad)) {
      throw new DatosInvalidosError('finalidad', 'Elija si es para atención o para conocimiento.');
    }
    if (n.areaDestinoId === n.responsable.areaId) throw new AreaDestinoIgualOrigenError();
    return new Derivacion({
      id: n.id,
      operacionId: n.operacionId,
      expedienteId: n.expedienteId,
      expedienteCodigo: n.expedienteCodigo,
      areaOrigenId: n.responsable.areaId,
      areaDestinoId: n.areaDestinoId,
      areaSugeridaId: n.areaSugeridaId ?? null,
      responsableId: n.responsable.id,
      responsableRol: n.responsable.rol,
      creadaEn: n.creadaEn,
      indicaciones,
      finalidad: n.finalidad,
      esDevolucion: false,
      devuelveId: null,
      derivaDesdeId: n.derivaDesdeId ?? null,
      estado: 'PENDIENTE_RECEPCION',
      recibidaEn: null,
      recibidaPor: null,
      cerradaEn: null,
      cerradaPor: null,
      cerradaPorDerivacionId: null,
    });
  }

  /**
   * El personal del área de destino confirma la recepción (T096; FR-011). Devuelve la derivación
   * RECIBIDA; esta no cambia. Otra área: 403. Ya no pendiente: 409 con el estado actual (H2-E4).
   */
  confirmarRecepcion(n: { areaId: string; usuarioId: string; en: Date }): Derivacion {
    if (n.areaId !== this.areaDestinoId) {
      throw new AccesoDenegadoError(
        'Solo el personal del área de destino confirma la recepción.',
        'NO_ES_AREA_DESTINO',
      );
    }
    if (this.estado !== 'PENDIENTE_RECEPCION') throw new DerivacionCambioEstadoError(this.estado);
    return new Derivacion({
      ...this,
      estado: 'RECIBIDA',
      recibidaEn: n.en,
      recibidaPor: n.usuarioId,
    });
  }

  /**
   * El área de destino pasa el expediente a otra y cierra su derivación como DERIVADA (T117;
   * FR-018, H3-E1). Devuelve la derivación cerrada; esta no cambia. Solo se cierra una RECIBIDA:
   * pendiente pide confirmar antes (H3-E2); cerrada por otra persona, 409 con el estado actual.
   */
  cerrarPorDerivacion(n: {
    areaId: string;
    usuarioId: string;
    derivacionNuevaId: string;
    en: Date;
  }): Derivacion {
    if (n.areaId !== this.areaDestinoId) {
      throw new AccesoDenegadoError(
        'Solo el personal del área de destino deriva el expediente.',
        'NO_ES_AREA_DESTINO',
      );
    }
    if (this.estado === 'PENDIENTE_RECEPCION') throw new RecepcionNoConfirmadaError();
    if (this.estado !== 'RECIBIDA') throw new DerivacionCambioEstadoError(this.estado);
    return new Derivacion({
      ...this,
      estado: 'DERIVADA',
      cerradaEn: n.en,
      cerradaPor: n.usuarioId,
      cerradaPorDerivacionId: n.derivacionNuevaId,
    });
  }
}

export type DatosDerivacion = {
  -readonly [
    K in keyof Derivacion as Derivacion[K] extends (...a: never[]) => unknown ? never : K
  ]: Derivacion[K];
};

/**
 * Lo que la bandeja muestra por defecto (FR-010, research D7 y D8): las pendientes de recepción y
 * las de atención recibidas. Con FR-015 en false, las de conocimiento pendientes no cuentan como
 * pendientes. El repositorio aplica la misma regla en SQL.
 */
export function pendienteEnBandeja(
  d: Pick<Derivacion, 'estado' | 'finalidad'>,
  conocimientoConfirma: boolean,
): boolean {
  if (d.estado === 'PENDIENTE_RECEPCION') return conocimientoConfirma || d.finalidad === 'ATENCION';
  return d.estado === 'RECIBIDA' && d.finalidad === 'ATENCION';
}
