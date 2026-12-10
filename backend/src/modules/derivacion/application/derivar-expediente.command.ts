/** Entrada y salida de derivar (T071). */
import type { DatosDerivacion } from '../domain/derivacion.js';
import type { Finalidad } from '../domain/finalidad.js';

export interface DerivarExpedienteComando {
  expedienteId: string;
  usuario: { id: string; nombreUsuario: string; rol: string; areaId: string };
  claveIdempotencia: string;
  /** Con valor, es una derivación desde un área (historia 3), o la devolución recibida que Mesa de Partes vuelve a derivar (historia 4). */
  desdeDerivacionId?: string;
  documentoTemporalId?: string;
  destinos: Array<{ areaId: string; finalidad: Finalidad; indicaciones: string }>;
}

export type DerivacionVista = DatosDerivacion & {
  areaOrigen: { id: string; nombre: string };
  areaDestino: { id: string; nombre: string };
  responsable: { nombreUsuario: string; rol: string };
  recibida: { en: Date; por: string } | null;
  cerrada: { en: Date; por: string; porDerivacionId: string } | null;
  documento: { nombre: string; tamanoBytes: number; huella: string } | null;
};

export interface ResultadoDerivar {
  operacionId: string;
  derivaciones: DerivacionVista[];
  /** La derivación que quedó DERIVADA en la misma operación (FR-018), si se cerró alguna. */
  cerrada: DerivacionVista | null;
  /** true si es la respuesta a una Idempotency-Key ya usada. */
  repetida: boolean;
}
