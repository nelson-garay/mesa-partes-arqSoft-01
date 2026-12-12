/**
 * PoliticaIntentos (T054; research D2, ADR-017; FR-017): la regla de «reservar antes de verificar».
 * Es el modelo en memoria de lo que hace, de forma atómica, la sentencia de PostgreSQL de
 * `PostgresContadoresIntentos`: la prueba de integración comprueba que ambos se comportan igual.
 * El máximo y las ventanas vienen de la configuración (AC07), no se guardan en la fila.
 */
export interface LimiteIntentos {
  intentos: number;
  ventanaMinutos: number;
  bloqueoMinutos: number;
}

export type TipoContador = 'CODIGO' | 'ORIGEN';

export interface EstadoContador {
  ventanaDesde: Date;
  intentos: number;
  bloqueadoHasta: Date | null;
}

/** Lo que devuelve reservar (ADR-017): el estado nuevo y la decisión. */
export interface ResultadoReserva {
  permitido: boolean;
  bloqueadoHasta: Date | null;
  /** Solo la reserva que fija el bloqueo lo informa: así el evento se registra una vez. */
  fijoElBloqueo: boolean;
  intentos: number;
  /** Inicio de la ventana a la que pertenece la reserva (para devolverla). */
  ventanaDesde: Date;
}

const MINUTO = 60_000;

export class PoliticaIntentos {
  constructor(private readonly limite: LimiteIntentos) {}

  reservar(
    actual: EstadoContador | null,
    ahora: Date,
  ): ResultadoReserva & { estado: EstadoContador } {
    const bloqueado = actual?.bloqueadoHasta != null && actual.bloqueadoHasta > ahora;
    const ventanaVencida =
      actual !== null &&
      ahora.getTime() >= actual.ventanaDesde.getTime() + this.limite.ventanaMinutos * MINUTO;
    const bloqueoVencido = actual?.bloqueadoHasta != null && actual.bloqueadoHasta <= ahora;

    // Un bloqueo vigente manda sobre el vencimiento de la ventana: no se extiende ni se reinicia.
    if (bloqueado && actual) {
      return {
        permitido: false,
        bloqueadoHasta: actual.bloqueadoHasta,
        fijoElBloqueo: false,
        intentos: actual.intentos,
        ventanaDesde: actual.ventanaDesde,
        estado: actual,
      };
    }
    let estado: EstadoContador =
      actual === null || ventanaVencida || bloqueoVencido
        ? { ventanaDesde: ahora, intentos: 1, bloqueadoHasta: null }
        : { ...actual, intentos: actual.intentos + 1 };

    // Se bloquea solo cuando los intentos SUPERAN el máximo: del 1.º al máximo se verifica.
    const fija = estado.intentos > this.limite.intentos;
    if (fija) {
      estado = {
        ...estado,
        bloqueadoHasta: new Date(ahora.getTime() + this.limite.bloqueoMinutos * MINUTO),
      };
    }
    return {
      permitido: !fija,
      bloqueadoHasta: estado.bloqueadoHasta,
      fijoElBloqueo: fija,
      intentos: estado.intentos,
      ventanaDesde: estado.ventanaDesde,
      estado,
    };
  }

  /** Un acierto devuelve su reserva: sobre la misma ventana, sin bajar de 0 ni desbloquear. */
  devolver(actual: EstadoContador, ventanaDeLaReserva: Date): EstadoContador {
    const mismaVentana = actual.ventanaDesde.getTime() === ventanaDeLaReserva.getTime();
    if (!mismaVentana || actual.bloqueadoHasta !== null) return actual;
    return { ...actual, intentos: Math.max(actual.intentos - 1, 0) };
  }
}
