/**
 * Consulta pública de seguimiento (005, historia 3; contracts/openapi.yaml › /publico/seguimiento).
 * Sin sesión y sin cookie (research D12). El código y la clave van SOLO en el cuerpo de un POST:
 * nunca en la URL (FR-018). No se guardan en ningún almacenamiento: quien llama los mantiene en
 * memoria mientras dura la consulta.
 */
import { pedirArchivo } from './archivos';
import { enviarFormulario, solicitar } from './cliente';

export type EstadoSeguimiento = 'RECIBIDO' | 'EN_TRAMITE' | 'RESPONDIDO' | 'ARCHIVADO';

export interface PasoPublico {
  en: string;
  area: string;
  texto: string;
}

export interface DocumentoPublico {
  id: string;
  nombre: string;
  tipoMime: string;
  tamanoBytes: number;
}

export interface RespuestaPublica {
  id: string;
  area: string;
  en: string;
  texto: string;
  documentos: DocumentoPublico[];
}

export type ClaseDocumentoPublico = 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';

/** Documento vigente que el administrado presentó (004, FR-017): sin huella, ruta ni descarga. */
export interface DocumentoVigentePublico {
  id: string;
  nombre: string;
  clase: ClaseDocumentoPublico;
  presentadoEn: string;
}

/** Observación vigente (004, FR-015): solo motivo y fecha; sin personal, rol ni área. */
export interface ObservacionPublica {
  desde: string;
  motivo: string;
  documentos: DocumentoVigentePublico[];
}

export interface DeclaracionDeDocumento {
  accion: 'AGREGA' | 'REEMPLAZA';
  reemplazaDocumentoId?: string;
}

export interface SubsanacionRecibida {
  codigo: string;
  recibidaEn: string;
  documentos: Array<{ nombre: string; accion: 'AGREGA' | 'REEMPLAZA' }>;
}

/** La lista blanca del administrado (FR-014): no hay datos del personal ni internos. */
export interface SeguimientoPublico {
  codigo: string;
  estado: EstadoSeguimiento;
  estadoTexto: string;
  areaActual: string;
  tipoTramite: string | null;
  recibidoEn: string;
  recorrido: PasoPublico[];
  respuestas: RespuestaPublica[];
  /** Ausente si no hay una observación vigente (004, FR-015). */
  observacion?: ObservacionPublica;
}

export interface CredencialesDeConsulta {
  codigo: string;
  clave: string;
}

const RUTA = '/publico/seguimiento';

export const apiConsulta = {
  async consultar(credenciales: CredencialesDeConsulta): Promise<SeguimientoPublico> {
    return (
      await solicitar<SeguimientoPublico>('POST', RUTA, {
        cuerpo: credenciales,
        sinCredenciales: true,
      })
    ).datos;
  },

  /** Descarga por POST con código y clave en el cuerpo: no hay enlaces con la clave. */
  descargarDocumento(documentoId: string, credenciales: CredencialesDeConsulta): Promise<Blob> {
    return pedirArchivo('POST', `/api/v1${RUTA}/documentos/${encodeURIComponent(documentoId)}`, {
      cuerpo: credenciales,
      sinCredenciales: true,
    });
  },

  /**
   * Presenta la subsanación (004, ADR-025): una sola petición multipart con el orden obligatorio
   * `codigo`, `clave`, `declaraciones` y `archivos`. La clave va en el cuerpo, nunca en la URL.
   */
  async subsanar(
    credenciales: CredencialesDeConsulta,
    declaraciones: DeclaracionDeDocumento[],
    archivos: File[],
    claveIdempotencia: string,
  ): Promise<SubsanacionRecibida> {
    const datos = new FormData();
    datos.append('codigo', credenciales.codigo);
    datos.append('clave', credenciales.clave);
    datos.append('declaraciones', JSON.stringify(declaraciones));
    for (const archivo of archivos) datos.append('archivos', archivo, archivo.name);
    return (
      await enviarFormulario<SubsanacionRecibida>(`${RUTA}/subsanacion`, datos, {
        cabeceras: { 'Idempotency-Key': claveIdempotencia },
        sinCredenciales: true,
      })
    ).datos;
  },
};
