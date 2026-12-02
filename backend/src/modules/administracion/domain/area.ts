/**
 * Entidad Área (T039; data-model.md › area.nombre, area.estado, area.version).
 * T106 (US4) completa el comportamiento: renombrar, activar y desactivar con la comprobación de uso.
 */
import { DatosInvalidosError } from '../../../shared/errores.js';

export type EstadoArea = 'ACTIVA' | 'DESACTIVADA';

/** Igual que `administracion.normalizar_nombre`: sin mayúsculas, sin tildes, sin espacios extremos. */
export function normalizarNombre(nombre: string): string {
  return nombre.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
}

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
}
