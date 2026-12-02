/**
 * Puerto RepositorioAreas (T040). US3 agrega la lectura con bloqueo compartido y el listado por
 * estado; T107 (US4) agrega el bloqueo exclusivo, el uso del área y la actualización.
 */
import type { Area, EstadoArea } from './area.js';

export interface RepositorioAreas {
  /** Crea un área activa. Rechaza un nombre repetido (sin distinguir mayúsculas ni tildes). */
  crear(nombre: string): Promise<Area>;
  /**
   * Con `bloquear`, dentro de una transacción toma la fila con FOR SHARE: mientras se asigna el
   * área, nadie puede desactivarla (la desactivación la bloquea con FOR UPDATE).
   */
  obtener(id: string, opciones?: { bloquear?: boolean }): Promise<Area | null>;
  listarActivas(): Promise<Area[]>;
  /** Todas las áreas, o las del estado indicado, por nombre. */
  listar(estado?: EstadoArea): Promise<Area[]>;
}
