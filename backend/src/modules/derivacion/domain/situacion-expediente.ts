/**
 * Las derivaciones de un expediente, leídas bajo su bloqueo (T063; data-model.md ›
 * SituacionExpediente, research D2).
 */
import { esVigente, type EstadoDerivacion } from './estado-derivacion.js';
import type { Finalidad } from './finalidad.js';

export interface DerivacionDelExpediente {
  id: string;
  areaDestinoId: string;
  finalidad: Finalidad;
  estado: EstadoDerivacion;
}

export class SituacionExpediente {
  constructor(private readonly derivaciones: readonly DerivacionDelExpediente[]) {}

  vigentesDe(areaId: string): DerivacionDelExpediente[] {
    return this.derivaciones.filter((d) => d.areaDestinoId === areaId && esVigente(d.estado));
  }

  atencionesVigentes(): DerivacionDelExpediente[] {
    return this.derivaciones.filter((d) => d.finalidad === 'ATENCION' && esVigente(d.estado));
  }

  /**
   * Por ahora solo el ingreso: sin ninguna derivación, lo deriva el Operador de Mesa de Partes.
   * Derivar desde un área (y volver a derivar una devolución) llega con las historias 3 y 4.
   */
  habilitaDerivar(_areaId: string, rol: string): boolean {
    return rol === 'OPERADOR_MESA_PARTES' && this.derivaciones.length === 0;
  }
}
