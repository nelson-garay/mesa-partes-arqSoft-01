/** Puerto RepositorioEnvios (T039; data-model.md › envio.*). */
import type { Envio } from './envio.js';

export interface RepositorioEnvios {
  crear(envio: Envio): Promise<void>;
  /** Con `bloquear`, FOR UPDATE dentro de la transacción en curso. */
  obtener(id: string, opciones?: { bloquear?: boolean }): Promise<Envio | null>;
  /** Guarda el avance del envío (estado, intentos, error, causa, contenido y fechas). */
  guardar(envio: Envio): Promise<void>;
  /** Envíos de una referencia, del más reciente al más antiguo (FR-024). */
  deReferencia(tipo: string, id: string): Promise<Envio[]>;
}
