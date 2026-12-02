/** Puerto RepositorioEventos (T031): el historial solo se anexa y se consulta (FR-028). */
import type { EventoRegistrado, NuevoEvento } from './evento.js';

export interface RepositorioEventos {
  /**
   * Anexa el evento al final de la cadena: asigna secuencia, id, fecha y hora del servidor y
   * huella. Debe ejecutarse dentro de una transacción (la del caso de uso que lo registra).
   */
  anexar(evento: NuevoEvento): Promise<EventoRegistrado>;
  existe(id: string): Promise<boolean>;
}
