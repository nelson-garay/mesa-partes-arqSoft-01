/**
 * Llamadas a /derivacion/* del personal (003, contracts/openapi.yaml; T077). Derivar lleva una
 * Idempotency-Key por formulario (003 research D2).
 */
import { pedirArchivo, subirArchivo } from './archivos';
import { solicitar } from './cliente';
import type {
  AdjuntoTemporal,
  ClaseDocumento,
  CondicionesCongeladas,
  DocumentoRecibido,
  TipoDocumentoIdentidad,
} from './publico';

export type Finalidad = 'ATENCION' | 'CONOCIMIENTO';

export interface Preparacion {
  expedienteId: string;
  codigo: string;
  puedeDerivar: boolean;
  motivoNoPuede: string | null;
  desdeDerivacionId: string | null;
  esIngreso: boolean;
  /** Al derivar quedará además marcado como revisado. */
  revisionPendiente: boolean;
  areaSugerida: { id: string; nombre: string } | null;
  avisoSugerencia: 'SIN_SUGERENCIA_FUERA_DE_CATALOGO' | 'AREA_SUGERIDA_INACTIVA' | null;
  admiteVariosDestinos: boolean;
  finalidadesPermitidas: Finalidad[];
  areasActivas: Array<{ id: string; nombre: string; personalActivo: number }>;
}

export interface SolicitudDerivacion {
  documentoTemporalId?: string;
  destinos: Array<{ areaId: string; finalidad: Finalidad; indicaciones: string }>;
}

export interface ResultadoDerivacion {
  operacionId: string;
  derivaciones: Array<{ id: string; areaDestino: { id: string; nombre: string } }>;
}

// ------------------------------------------------------------------ Historia 2 (T103)

export type EstadoDerivacion = 'PENDIENTE_RECEPCION' | 'RECIBIDA' | 'DEVUELTA' | 'DERIVADA';

/** contracts/openapi.yaml › Derivacion. */
export interface DerivacionVista {
  id: string;
  operacionId: string;
  expedienteId: string;
  expedienteCodigo: string;
  areaOrigen: { id: string; nombre: string };
  areaDestino: { id: string; nombre: string };
  responsable: { nombreUsuario: string; rol: string };
  creadaEn: string;
  /** En una devolución, el motivo. */
  indicaciones: string;
  finalidad: Finalidad;
  esDevolucion: boolean;
  devuelveId: string | null;
  derivaDesdeId: string | null;
  estado: EstadoDerivacion;
  recibida: { en: string; por: string } | null;
  cerrada: { en: string; por: string; porDerivacionId: string } | null;
  /** Solo si el área todavía puede ver los documentos del expediente. */
  documento: { nombre: string; tamanoBytes: number; huella: string } | null;
}

export type ItemBandejaArea = DerivacionVista & {
  tipoTramite: string | null;
  claseDocumento: ClaseDocumento | null;
  /** null en las derivaciones cerradas (FR-009, FR-026). */
  administrado: string | null;
};

export interface FiltrosBandejaArea {
  vista?: 'PENDIENTES' | 'TODAS';
  estado?: EstadoDerivacion;
  finalidad?: Finalidad;
  desde?: string;
  hasta?: string;
  codigo?: string;
  pagina?: number;
  tamanoPagina?: number;
}

/** contracts/openapi.yaml › DetalleParaArea. */
export interface DetalleParaArea {
  expedienteId: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: string;
  fechaPresentacion: string;
  tipoTramite: string | null;
  condiciones: CondicionesCongeladas | null;
  claseDocumento: ClaseDocumento | null;
  asunto: string | null;
  /** Solo con una derivación vigente de atención (research D5). */
  sinVoucher?: boolean;
  administrado: {
    tipoDocumento: TipoDocumentoIdentidad;
    numeroDocumento: string;
    nombres: string;
    apellidos: string;
    correo?: string;
    telefono?: string;
    entidad?: { razonSocial: string; ruc: string };
  };
  documentos: DocumentoRecibido[];
  derivacionesVigentes: DerivacionVista[];
}

export const apiDerivacion = {
  async bandeja(
    filtros: FiltrosBandejaArea = {},
  ): Promise<{ elementos: ItemBandejaArea[]; total: number }> {
    const consulta = new URLSearchParams();
    for (const [clave, valor] of Object.entries(filtros)) {
      if (valor !== undefined && valor !== '') consulta.set(clave, String(valor));
    }
    const texto = consulta.toString();
    return (
      await solicitar<{ elementos: ItemBandejaArea[]; total: number }>(
        'GET',
        `/derivacion/bandeja${texto ? `?${texto}` : ''}`,
      )
    ).datos;
  },

  async derivacion(id: string): Promise<DerivacionVista> {
    return (await solicitar<DerivacionVista>('GET', `/derivacion/derivaciones/${id}`)).datos;
  },

  async confirmarRecepcion(id: string): Promise<DerivacionVista> {
    return (await solicitar<DerivacionVista>('POST', `/derivacion/derivaciones/${id}/recepcion`))
      .datos;
  },

  async expediente(expedienteId: string): Promise<DetalleParaArea> {
    return (await solicitar<DetalleParaArea>('GET', `/derivacion/expedientes/${expedienteId}`))
      .datos;
  },

  descargarDocumento(expedienteId: string, documentoId: string): Promise<Blob> {
    return pedirArchivo(
      'GET',
      `/api/v1/derivacion/expedientes/${expedienteId}/documentos/${documentoId}`,
    );
  },

  descargarDocumentoDerivacion(operacionId: string): Promise<Blob> {
    return pedirArchivo('GET', `/api/v1/derivacion/operaciones/${operacionId}/documento`);
  },

  async preparacion(expedienteId: string): Promise<Preparacion> {
    return (
      await solicitar<Preparacion>('GET', `/derivacion/expedientes/${expedienteId}/preparacion`)
    ).datos;
  },

  async derivar(
    expedienteId: string,
    claveIdempotencia: string,
    cuerpo: SolicitudDerivacion,
  ): Promise<ResultadoDerivacion> {
    return (
      await solicitar<ResultadoDerivacion>(
        'POST',
        `/derivacion/expedientes/${expedienteId}/derivaciones`,
        { cuerpo, cabeceras: { 'Idempotency-Key': claveIdempotencia } },
      )
    ).datos;
  },

  subirDocumento(archivo: File): Promise<AdjuntoTemporal> {
    return subirArchivo({ url: '/api/v1/derivacion/adjuntos', archivo });
  },
};
