/** Puerto RepositorioAdjuntos (T048; data-model.md › adjunto_temporal.*, research D10). */
import type { TipoMimeDocumento } from './documento.js';
import type { ClaseAdjunto } from './reglas-adjuntos.js';

/** Dueño de un adjunto: el token de envío (virtual) o el operador (presencial). */
export type DuenoAdjunto = { tipo: 'TOKEN'; tokenHash: Buffer } | { tipo: 'USUARIO'; id: string };

export interface AdjuntoTemporal {
  id: string;
  clase: ClaseAdjunto;
  nombreOriginal: string;
  tipoMime: TipoMimeDocumento;
  tamanoBytes: number;
  sha256: Buffer;
  creadoEn: Date;
  expiraEn: Date;
  usadoEn: Date | null;
}

export interface RepositorioAdjuntos {
  crear(nuevo: {
    /** El nombre del archivo ya escrito en temporal/ (si falta, la base genera uno). */
    id?: string;
    dueno: DuenoAdjunto;
    clase: ClaseAdjunto;
    nombreOriginal: string;
    tipoMime: TipoMimeDocumento;
    tamanoBytes: number;
    sha256: Buffer;
    expiraEn: Date;
  }): Promise<AdjuntoTemporal>;
  /** Los adjuntos de ese dueño con esos ids, bloqueados con FOR UPDATE (en orden de ids). */
  bloquearDeDueno(dueno: DuenoAdjunto, ids: string[]): Promise<AdjuntoTemporal[]>;
  marcarUsados(ids: string[], usadoEn: Date): Promise<void>;
  /** Para la limpieza: los no usados ya vencidos. */
  vencidos(ahora: Date, limite: number): Promise<AdjuntoTemporal[]>;
  borrar(id: string): Promise<void>;
}
