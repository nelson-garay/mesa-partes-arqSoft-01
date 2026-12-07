/** Puerto AlmacenDocumentos (T048; research D2, ADR-012). Las rutas son relativas al volumen. */
export interface AlmacenDocumentos {
  /** Ruta absoluta del archivo temporal de un adjunto (temporal/<id>). */
  rutaTemporal(idTemporal: string): string;
  /** Los bytes de un adjunto temporal ya escrito (como máximo ADJUNTO_MAXIMO_MB). */
  leerTemporal(idTemporal: string): Promise<Buffer>;
  /** Enlaza el temporal en la ruta definitiva de solo lectura; FALLA si el destino existe. */
  enlazar(idTemporal: string, ruta: string): Promise<void>;
  /** Quita un enlace recién creado (reversión del registro, mejor esfuerzo). */
  quitarEnlace(ruta: string): Promise<void>;
  /** Tras confirmar: borra el temporal y deja el documento de solo lectura. */
  confirmar(idTemporal: string, ruta: string): Promise<void>;
  borrarTemporal(idTemporal: string): Promise<void>;
  /** SHA-256 del archivo completo. */
  huellaDe(ruta: string): Promise<Buffer>;
  /** Los bytes, solo si coinciden con la huella (FR-009); si no, DocumentoAlteradoError. */
  leerVerificado(ruta: string, sha256: Buffer): Promise<Buffer>;
  /** Rutas relativas de todos los archivos de documentos/ (verificación semanal). */
  recorrerDocumentos(): AsyncIterable<string>;
}
