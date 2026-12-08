/**
 * Documento del expediente (T048; data-model.md › documento.*). Su id es también el nombre del
 * archivo en el volumen: documentos/AAAA/MM/<id> (research D2).
 */
import type { ClaseAdjunto } from './reglas-adjuntos.js';
import { fechaEnLima } from './fecha-presentacion.js';

export type TipoMimeDocumento = 'application/pdf' | 'application/zip';

export interface NuevoDocumento {
  id: string;
  clase: ClaseAdjunto;
  nombreOriginal: string;
  tipoMime: TipoMimeDocumento;
  tamanoBytes: number;
  sha256: Buffer;
  ruta: string;
  incorporadoEn: Date;
  incorporadoPorTipo: 'ADMINISTRADO' | 'USUARIO';
  incorporadoPorId: string | null;
}

/** documentos/AAAA/MM/<id>, con el año y el mes de Lima. Nunca una ruta elegida por el cliente. */
export function rutaDocumento(id: string, incorporadoEn: Date): string {
  const fecha = fechaEnLima(incorporadoEn);
  return `documentos/${fecha.slice(0, 4)}/${fecha.slice(5, 7)}/${id}`;
}
