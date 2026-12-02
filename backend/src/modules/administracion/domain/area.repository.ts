/** Puerto RepositorioAreas (T040). T107 (US4) agrega bloqueo, uso del área y actualización. */
import type { Area } from './area.js';

export interface RepositorioAreas {
  /** Crea un área activa. Rechaza un nombre repetido (sin distinguir mayúsculas ni tildes). */
  crear(nombre: string): Promise<Area>;
  obtener(id: string): Promise<Area | null>;
  listarActivas(): Promise<Area[]>;
}
