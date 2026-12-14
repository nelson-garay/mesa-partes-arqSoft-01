/**
 * Observación de un área al administrado (FR-002, FR-005, FR-006; data-model.md › observacion.motivo,
 * observacion.responsable_rol, observacion.numero). Es inmutable: no se edita ni se elimina, y su cierre
 * es la existencia de su subsanación (ADR-024), no un campo suyo.
 */
import { DatosInvalidosError } from '../../../shared/errores.js';

/** data-model.md › observacion.motivo: de 1 a 2000 caracteres sin los espacios de los extremos. */
export const LARGO_MAXIMO_MOTIVO = 2000;

/** data-model.md › observacion.responsable_rol: Mesa de Partes nunca observa (FR-003). */
export const ROLES_QUE_OBSERVAN = ['USUARIO_AREA', 'DIRECCION_GENERAL'] as const;

export interface DatosObservacion {
  id: string;
  expedienteId: string;
  expedienteCodigo: string;
  /** data-model.md › observacion.numero: 1, 2, 3… por expediente. */
  numero: number;
  motivo: string;
  areaId: string;
  /** Copia del nombre del área al registrar (data-model.md › observacion.area_nombre). */
  areaNombre: string;
  responsableId: string;
  responsableRol: string;
  /** Envío del aviso en Notificaciones; nulo si el expediente no tiene correo (ADR-029). */
  envioId: string | null;
  claveIdempotencia: string;
  registradaEn: Date;
}

export class Observacion implements DatosObservacion {
  private constructor(private readonly datos: DatosObservacion) {
    Object.freeze(this);
  }

  /** Valida y crea. Lanza DatosInvalidosError si el motivo, el número o el rol no son válidos. */
  static crear(datos: DatosObservacion): Observacion {
    const motivo = datos.motivo.trim();
    if (motivo.length === 0) {
      throw new DatosInvalidosError('motivo', 'Escriba el motivo de la observación.');
    }
    if (motivo.length > LARGO_MAXIMO_MOTIVO) {
      throw new DatosInvalidosError(
        'motivo',
        `El motivo admite hasta ${LARGO_MAXIMO_MOTIVO} caracteres.`,
      );
    }
    if (!Number.isInteger(datos.numero) || datos.numero < 1) {
      throw new DatosInvalidosError('numero', 'El número de la observación empieza en 1.');
    }
    if (!(ROLES_QUE_OBSERVAN as readonly string[]).includes(datos.responsableRol)) {
      throw new DatosInvalidosError('responsableRol', 'Ese rol no puede observar expedientes.');
    }
    return new Observacion({ ...datos, motivo });
  }

  /** Reconstruye una observación ya guardada, sin volver a validarla. */
  static reconstruir(datos: DatosObservacion): Observacion {
    return new Observacion(datos);
  }

  get id() {
    return this.datos.id;
  }
  get expedienteId() {
    return this.datos.expedienteId;
  }
  get expedienteCodigo() {
    return this.datos.expedienteCodigo;
  }
  get numero() {
    return this.datos.numero;
  }
  get motivo() {
    return this.datos.motivo;
  }
  get areaId() {
    return this.datos.areaId;
  }
  get areaNombre() {
    return this.datos.areaNombre;
  }
  get responsableId() {
    return this.datos.responsableId;
  }
  get responsableRol() {
    return this.datos.responsableRol;
  }
  get envioId() {
    return this.datos.envioId;
  }
  get claveIdempotencia() {
    return this.datos.claveIdempotencia;
  }
  get registradaEn() {
    return this.datos.registradaEn;
  }
}
