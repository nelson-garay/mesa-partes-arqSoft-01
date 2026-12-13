/**
 * Puerto ObservacionesPublicas del consumidor (ADR-028): la observación vigente del expediente, en
 * lenguaje del administrado. Lo cumple por estructura `crearObservacionesPublicas` de Observaciones,
 * inyectado por `aplicacion.ts`; Consulta no importa ese módulo. Solo se lee la VIGENTE.
 */
export interface ObservacionPublica {
  id: string;
  motivo: string;
  registradaEn: Date;
}

/** Lista blanca (FR-017): nombre, clase y fecha. Sin huella, sin ruta y sin descarga. */
export interface DocumentoVigentePublico {
  id: string;
  nombre: string;
  clase: 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';
  presentadoEn: Date;
}

export interface ObservacionesPublicas {
  vigenteDe(expedienteId: string): Promise<ObservacionPublica | null>;
  /** Solo se pide si hay una observación vigente. */
  documentosVigentes(expedienteId: string): Promise<DocumentoVigentePublico[]>;
}
