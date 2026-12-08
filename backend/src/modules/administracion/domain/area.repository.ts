/**
 * Puerto RepositorioAreas (T040, T107). US3 agregó la lectura con bloqueo compartido y el
 * listado por estado; US4 agrega el bloqueo exclusivo, el conteo de uso y la actualización con
 * bloqueo optimista por `area.version`.
 */
import type { Area, EstadoArea, UsoEnAdministracion } from './area.js';

export interface RepositorioAreas {
  /** Crea un área activa. Rechaza un nombre repetido (sin distinguir mayúsculas ni tildes). */
  crear(nombre: string): Promise<Area>;
  /**
   * Con `bloquear`, dentro de una transacción toma la fila con FOR SHARE: mientras se asigna el
   * área, nadie puede desactivarla (la desactivación la bloquea con FOR UPDATE).
   */
  obtener(id: string, opciones?: { bloquear?: boolean }): Promise<Area | null>;
  /** El área con FOR UPDATE, para cambiarla (research D6): espera a quien la esté asignando. */
  obtenerParaModificar(id: string): Promise<Area | null>;
  /** Cuántos usuarios activos y tipos de trámite activos la usan; nunca quiénes (FR-020). */
  contarUso(id: string): Promise<UsoEnAdministracion>;
  /**
   * Guarda nombre y estado si `version` no cambió (si cambió, ConflictoVersionError) e
   * incrementa la versión. Rechaza un nombre que choque con el de otra área.
   */
  actualizar(area: Area): Promise<Area>;
  listarActivas(): Promise<Area[]>;
  /** El área inicial: la primera que se registró (la del administrador inicial). */
  primeraCreada(): Promise<Area | null>;
  /** Todas las áreas, o las del estado indicado, por nombre. */
  listar(estado?: EstadoArea): Promise<Area[]>;
}
