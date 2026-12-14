/**
 * Lo que `observaciones` entrega a la consulta pública (ADR-028): solo lo del administrado. El motivo
 * se redacta para él; no hay nombres de personal, rol, área ni datos del aviso (FR-015, FR-017).
 */
export interface ObservacionPublica {
  id: string;
  motivo: string;
  registradaEn: Date;
}

export interface DocumentoVigentePublico {
  id: string;
  nombre: string;
  clase: 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';
  presentadoEn: Date;
}
