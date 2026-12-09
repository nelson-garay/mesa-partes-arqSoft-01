/**
 * Puerto RESERVADO para la firma digital de una derivación (T065; research D13). No se implementa
 * ni se usa en la 003: lo definirá la funcionalidad de firma.
 */
export interface SolicitudFirma {
  solicitar(operacionId: string): Promise<void>;
}
