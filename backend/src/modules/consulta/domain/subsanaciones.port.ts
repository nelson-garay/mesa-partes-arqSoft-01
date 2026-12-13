/**
 * Puerto Subsanaciones del consumidor (ADR-025): recibe la subsanación con las credenciales YA
 * verificadas. Lo cumple por estructura `observaciones.subsanaciones`, inyectado por `aplicacion.ts`;
 * Consulta no importa ese módulo ni al revés.
 */
export interface DeclaracionDeDocumento {
  accion: 'AGREGA' | 'REEMPLAZA';
  reemplazaDocumentoId?: string;
}

/** Un archivo ya escrito en temporal/ (lo dejó el almacenamiento de Recepción). */
export interface ArchivoRecibido {
  id: string;
  nombreOriginal: string;
  sha256: string;
}

export interface ResultadoSubsanacion {
  tipo: 'RECIBIDA';
  repetida: boolean;
  subsanacionId: string;
  recibidaEn: Date;
  documentos: Array<{ nombre: string; accion: 'AGREGA' | 'REEMPLAZA' }>;
}

export interface Subsanaciones {
  /** Lanza los errores de regla (400/409/413/422); quien llama quita los temporales si lanza. */
  presentar(e: {
    expediente: { id: string; codigo: string };
    claveIdempotencia: string;
    declaraciones: DeclaracionDeDocumento[];
    archivos: ArchivoRecibido[];
    /** 32 bytes aleatorios de la petición: dueño efímero del adjunto temporal (ADR-026). */
    duenoEfimero: Buffer;
  }): Promise<ResultadoSubsanacion>;
}
