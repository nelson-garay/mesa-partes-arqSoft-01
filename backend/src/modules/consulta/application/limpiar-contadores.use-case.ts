/** LimpiarContadoresUseCase (T058; research D2): acota la tabla; si no corre, nada se rompe. */
import type { ContadoresDeIntentos } from '../domain/contadores-intentos.port.js';

export class LimpiarContadoresUseCase {
  constructor(private readonly contadores: ContadoresDeIntentos) {}

  /** Devuelve cuántos contadores borró. Idempotente. */
  ejecutar(): Promise<number> {
    return this.contadores.limpiar();
  }
}
