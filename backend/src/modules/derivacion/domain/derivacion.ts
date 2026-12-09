/**
 * Derivación de un expediente a un área (T062; FR-004 a FR-007, data-model.md › derivacion). Sus
 * datos no cambian después de creada: solo se registran su recepción y su cierre (historias 2 a 4).
 */
import { AreaDestinoIgualOrigenError, DatosInvalidosError } from '../../../shared/errores.js';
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
      derivaDesdeId: null,
      estado: 'PENDIENTE_RECEPCION',
      recibidaEn: null,
      recibidaPor: null,
      cerradaEn: null,
      cerradaPor: null,
      cerradaPorDerivacionId: null,
    });
  }
}

export type DatosDerivacion = {
  -readonly [K in keyof Derivacion]: Derivacion[K];
};
