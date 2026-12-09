/**
 * Llamadas a /recepcion/* del personal (contracts/openapi.yaml › Recepción; T091, T105). Van con
 * la cookie de sesión. El registro lleva una Idempotency-Key por formulario (research D8); la
 * clave de consulta solo viene en la respuesta del registro y no se guarda aquí.
 */
import { pedirArchivo, subirArchivo } from './archivos';
import { solicitar } from './cliente';
import type {
  AdjuntoTemporal,
  Cargo,
  ClaseAdjunto,
  ClaseDocumento,
  RegistroConClave,
  TipoDocumentoIdentidad,
} from './publico';

const BASE = '/api/v1/recepcion';

export interface RegistroPresencial {
  ingreso: { tipoTramiteId: string } | { claseDocumento: ClaseDocumento; asunto: string };
  administrado: {
    tipoDocumento: TipoDocumentoIdentidad;
    numeroDocumento: string;
    nombres: string;
    apellidos: string;
    correo?: string;
    telefono?: string;
    entidad?: { razonSocial: string; ruc: string };
    aceptaTratamientoDatos?: boolean;
  };
  adjuntos: string[];
}

export type CanalIngreso = 'VIRTUAL' | 'PRESENCIAL';
export type FiltroRevision = 'PENDIENTE' | 'REVISADO' | 'TODOS';
export type FiltroDerivacion = 'PENDIENTE' | 'DERIVADO' | 'TODOS';

/** Los filtros de la bandeja (FR-025); lo que no se indica toma el valor por defecto del servidor. */
export interface FiltrosBandeja {
  canal?: CanalIngreso | 'TODOS';
  revision?: FiltroRevision;
  derivacion?: FiltroDerivacion;
  desde?: string;
  hasta?: string;
  tipoTramiteId?: string;
  codigo?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export interface ItemBandeja {
  id: string;
  codigo: string;
  canal: CanalIngreso;
  recibidoEn: string;
  tipoTramite: string | null;
  claseDocumento: ClaseDocumento | null;
  administrado: string;
  revisado: boolean;
  derivado: boolean;
}

export type CausaEnvio = 'DESTINATARIO' | 'CONFIGURACION' | 'TEMPORAL' | 'CONTENIDO_INVALIDO';

export interface EnvioNotificacion {
  id: string;
  estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO';
  intentos: number;
  ultimoError: string | null;
  causa: CausaEnvio | null;
  creadoEn: string;
  enviadoEn: string | null;
  fallidoEn: string | null;
  incluyeClave: boolean;
}

export type DetalleExpediente = Cargo & {
  datosAdministrado: {
    tipoDocumento: TipoDocumentoIdentidad;
    numeroDocumento: string;
    nombres: string;
    apellidos: string;
    correo: string | null;
    correoVerificado: boolean;
    telefono: string | null;
    razonSocial: string | null;
    ruc: string | null;
  };
  /** null en los ingresos presenciales: solo los virtuales se revisan. */
  revision: { revisado: boolean; revisadoEn: string | null; revisadoPor: string | null } | null;
  envios: EnvioNotificacion[];
  derivado: boolean;
  derivadoEn: string | null;
  /** false: ya se derivó y el área de quien consulta no tiene una derivación vigente (003). */
  documentosDisponibles: boolean;
};

export const apiRecepcion = {
  async bandeja(
    filtros: FiltrosBandeja = {},
  ): Promise<{ elementos: ItemBandeja[]; total: number }> {
    const consulta = new URLSearchParams();
    for (const [clave, valor] of Object.entries(filtros)) {
      if (valor !== undefined && valor !== '') consulta.set(clave, String(valor));
    }
    const texto = consulta.toString();
    return (
      await solicitar<{ elementos: ItemBandeja[]; total: number }>(
        'GET',
        `/recepcion/expedientes${texto ? `?${texto}` : ''}`,
      )
    ).datos;
  },

  /** Abrirlo deja EXPEDIENTE_CONSULTADO en el historial (FR-020). */
  async detalle(id: string): Promise<DetalleExpediente> {
    return (await solicitar<DetalleExpediente>('GET', `/recepcion/expedientes/${id}`)).datos;
  },

  /** El servidor comprueba la huella antes de enviar; un documento alterado llega como 500. */
  descargarDocumento(id: string, documentoId: string): Promise<Blob> {
    return pedirArchivo('GET', `${BASE}/expedientes/${id}/documentos/${documentoId}`);
  },

  async marcarRevisado(id: string): Promise<void> {
    await solicitar('POST', `/recepcion/expedientes/${id}/revision`);
  },

  /** Un envío nuevo del cargo, sin la clave (FR-017, FR-024). */
  async reenviar(id: string, envioId: string): Promise<EnvioNotificacion> {
    return (
      await solicitar<EnvioNotificacion>(
        'POST',
        `/recepcion/expedientes/${id}/notificaciones/${envioId}/reenvio`,
      )
    ).datos;
  },

  subirAdjunto(
    clase: ClaseAdjunto,
    archivo: File,
    alAvanzar?: (fraccion: number) => void,
  ): Promise<AdjuntoTemporal> {
    return subirArchivo({ url: `${BASE}/adjuntos`, clase, archivo, alAvanzar });
  },

  async registrar(
    claveIdempotencia: string,
    cuerpo: RegistroPresencial,
  ): Promise<RegistroConClave> {
    return (
      await solicitar<RegistroConClave | Cargo>('POST', '/recepcion/expedientes', {
        cuerpo,
        cabeceras: { 'Idempotency-Key': claveIdempotencia },
      })
    ).datos as RegistroConClave;
  },

  /** El cargo en PDF con la clave, justo después del registro (FR-017). */
  cargoConClave(id: string, claveConsulta: string): Promise<Blob> {
    return pedirArchivo('POST', `${BASE}/expedientes/${id}/cargo`, { cuerpo: { claveConsulta } });
  },

  /** Reimpresión: sin la clave y con la leyenda; queda en el historial (FR-017). */
  reimprimirCargo(id: string): Promise<Blob> {
    return pedirArchivo('GET', `${BASE}/expedientes/${id}/cargo`);
  },
};
