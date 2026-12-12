/**
 * Puerto ContadoresDeIntentos del consumidor (T055; ADR-017). Cada llamada es una sentencia
 * AUTÓNOMA, fuera de la unidad de trabajo (ADR-011 no aplica): se confirma antes de verificar la
 * clave, no retiene el candado de fila durante Argon2id y persiste aunque falle el evento.
 */
import type { LimiteIntentos, ResultadoReserva, TipoContador } from './politica-intentos.js';

export type { LimiteIntentos, ResultadoReserva, TipoContador };

export interface ContadoresDeIntentos {
  /** Reserva un intento ANTES de verificar; bloquea cuando los intentos superan el máximo. */
  reservar(tipo: TipoContador, clave: Buffer, limite: LimiteIntentos): Promise<ResultadoReserva>;
  /** Devuelve la reserva de un acierto (sin bajar de 0 ni desbloquear). */
  devolver(tipo: TipoContador, clave: Buffer, reserva: ResultadoReserva): Promise<void>;
  /** Borra los contadores vencidos; conserva los bloqueos vigentes. Devuelve cuántos borró. */
  limpiar(): Promise<number>;
}
