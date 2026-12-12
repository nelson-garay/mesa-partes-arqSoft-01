/**
 * Consulta pública de seguimiento (005, historia 3; contracts/openapi.yaml › /publico/seguimiento).
 * Sin sesión y sin cookie (research D12). El código y la clave van SOLO en el cuerpo de un POST:
 * nunca en la URL (FR-018). No se guardan en ningún almacenamiento: quien llama los mantiene en
 * memoria mientras dura la consulta.
 */
import { pedirArchivo } from './archivos';
import { solicitar } from './cliente';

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
};
