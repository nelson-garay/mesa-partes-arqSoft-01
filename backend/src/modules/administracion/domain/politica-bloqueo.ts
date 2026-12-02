/**
 * Política de bloqueo por intentos fallidos (T054, FR-007, research D2), sobre
 * `data-model.md › usuario.intentos_fallidos` y `usuario.bloqueado_hasta`.
 * - El N-ésimo fallo seguido (5 por defecto) bloquea la cuenta M minutos (15 por defecto).
 * - Al bloquear, el conteo vuelve a cero: cuando el bloqueo vence hay otros N intentos.
 * - Un inicio exitoso reinicia el conteo. Ambos valores son configurables.
 */

export interface EstadoAcceso {
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
}

export class PoliticaBloqueo {
  constructor(
    readonly intentos: number,
    readonly minutos: number,
  ) {}

  estaBloqueado(estado: EstadoAcceso, ahora: Date): boolean {
    return estado.bloqueadoHasta !== null && estado.bloqueadoHasta.getTime() > ahora.getTime();
  }

  /** Hubo un bloqueo y ya venció: corresponde registrar CUENTA_DESBLOQUEADA. */
  bloqueoVencido(estado: EstadoAcceso, ahora: Date): boolean {
    return estado.bloqueadoHasta !== null && estado.bloqueadoHasta.getTime() <= ahora.getTime();
  }

  alFallar(estado: EstadoAcceso, ahora: Date): { estado: EstadoAcceso; seBloqueo: boolean } {
    const intentos = estado.intentosFallidos + 1;
    if (intentos >= this.intentos) {
      return {
        estado: {
          intentosFallidos: 0,
          bloqueadoHasta: new Date(ahora.getTime() + this.minutos * 60_000),
        },
        seBloqueo: true,
      };
    }
    return { estado: { intentosFallidos: intentos, bloqueadoHasta: null }, seBloqueo: false };
  }

  alAcertar(): EstadoAcceso {
    return { intentosFallidos: 0, bloqueadoHasta: null };
  }
}
