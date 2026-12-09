/** Persistencia de las derivaciones (T065). Nada se borra (Principio II). */
import type { Derivacion } from './derivacion.js';
import type { DerivacionDelExpediente } from './situacion-expediente.js';

export interface Operacion {
  id: string;
  tipo: 'DERIVACION' | 'DEVOLUCION';
  usuarioId: string;
  claveIdempotencia: string;
  creadaEn: Date;
}

export interface DocumentoDerivacion {
  id: string;
  operacionId: string;
  nombreOriginal: string;
  tipoMime: string;
  tamanoBytes: number;
  sha256: Buffer;
  ruta: string;
  incorporadoEn: Date;
  incorporadoPor: string;
}

export interface OperacionRegistrada {
  operacion: Operacion;
  derivaciones: Derivacion[];
  documento: DocumentoDerivacion | null;
}

export interface RepositorioDerivaciones {
  /** Un solo cambio a la vez por expediente, hasta que termine la transacción (research D2). */
  bloquearExpediente(expedienteId: string): Promise<void>;
  buscarOperacion(usuarioId: string, clave: string): Promise<OperacionRegistrada | null>;
  deExpediente(expedienteId: string): Promise<DerivacionDelExpediente[]>;
  crearOperacion(operacion: Operacion): Promise<void>;
  insertar(derivacion: Derivacion): Promise<void>;
  insertarDocumento(documento: DocumentoDerivacion): Promise<void>;
}
