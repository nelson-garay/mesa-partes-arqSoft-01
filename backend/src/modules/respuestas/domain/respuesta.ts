/**
 * Respuesta del área al administrado (T020; FR-002, FR-004; data-model.md › respuesta.texto,
 * respuesta.corrige_id). Es inmutable: una corrección es otra respuesta que la referencia.
 */
import { DatosInvalidosError } from '../../../shared/errores.js';

/** data-model.md › respuesta.texto: de 1 a 5000 caracteres sin los espacios de los extremos. */
export const LARGO_MAXIMO_TEXTO = 5000;

export interface DatosRespuesta {
  id: string;
  expedienteId: string;
  expedienteCodigo: string;
  areaId: string;
  /** Copia del nombre del área al registrar (data-model.md). */
  areaNombre: string;
  responsableId: string;
  responsableRol: string;
  texto: string;
  /** data-model.md › respuesta.corrige_id. */
  corrigeId: string | null;
  /** Envío del aviso en Notificaciones; nulo si el expediente no tiene correo (D12). */
  envioId: string | null;
  claveIdempotencia: string;
  registradaEn: Date;
}

export class Respuesta implements DatosRespuesta {
  private constructor(private readonly datos: DatosRespuesta) {}

  /** Valida y crea. Lanza DatosInvalidosError si falta el texto o excede el límite. */
  static crear(datos: DatosRespuesta): Respuesta {
    const texto = datos.texto.trim();
    if (texto.length === 0) {
      throw new DatosInvalidosError('texto', 'Escriba la respuesta.');
    }
    if (texto.length > LARGO_MAXIMO_TEXTO) {
      throw new DatosInvalidosError(
        'texto',
        `La respuesta admite hasta ${LARGO_MAXIMO_TEXTO} caracteres.`,
      );
    }
    if (datos.corrigeId !== null && datos.corrigeId === datos.id) {
      throw new DatosInvalidosError('corrigeId', 'Una respuesta no se corrige a sí misma.');
    }
    return new Respuesta({ ...datos, texto });
  }

  /** Reconstruye una respuesta ya guardada, sin volver a validarla. */
  static reconstruir(datos: DatosRespuesta): Respuesta {
    return new Respuesta(datos);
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
  get texto() {
    return this.datos.texto;
  }
  get corrigeId() {
    return this.datos.corrigeId;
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
