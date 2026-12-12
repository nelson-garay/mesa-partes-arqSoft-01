/**
 * Llamadas a /derivacion/* del personal (003, contracts/openapi.yaml; T077). Derivar lleva una
 * Idempotency-Key por formulario (003 research D2).
 */
import type { ArchivoDelExpediente } from './archivo';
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
  /** La derivación del área desde la que se deriva (historia 3); ausente en el ingreso. */
  desdeDerivacionId?: string;
  documentoTemporalId?: string;
  destinos: Array<{ areaId: string; finalidad: Finalidad; indicaciones: string }>;
}

export interface ResultadoDerivacion {
  operacionId: string;
  derivaciones: Array<{ id: string; areaDestino: { id: string; nombre: string } }>;
  /** La derivación que quedó DERIVADA o DEVUELTA en la misma operación (FR-018, FR-021). */
  cerrada?: { id: string; estado: string } | null;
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

// ------------------------------------------------------------------ Historia 3 (T125)

/** contracts/openapi.yaml › GET /derivacion/enviados (FR-031): sin datos del administrado. */
export type ItemEnviado = DerivacionVista & {
  tipoTramite: string | null;
  claseDocumento: ClaseDocumento | null;
  /** Si fue devuelta, el motivo de la devolución. */
  motivoDevolucion: string | null;
};

export interface FiltrosEnviados {
  estado?: EstadoDerivacion;
  desde?: string;
  hasta?: string;
  codigo?: string;
  pagina?: number;
  tamanoPagina?: number;
}

/** contracts/openapi.yaml › GET /derivacion/expedientes/{id}/recorrido (FR-027). */
export interface RecorridoExpediente {
  codigo: string;
  /** false: solo trae la actuación del área del usuario. */
  completo: boolean;
  derivaciones: DerivacionVista[];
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
  /** Presente si el expediente está archivado: de solo lectura (005, historia 4). */
  archivo?: ArchivoDelExpediente | null;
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

  async enviados(
    filtros: FiltrosEnviados = {},
  ): Promise<{ elementos: ItemEnviado[]; total: number }> {
    const consulta = new URLSearchParams();
    for (const [clave, valor] of Object.entries(filtros)) {
      if (valor !== undefined && valor !== '') consulta.set(clave, String(valor));
    }
    const texto = consulta.toString();
    return (
      await solicitar<{ elementos: ItemEnviado[]; total: number }>(
        'GET',
        `/derivacion/enviados${texto ? `?${texto}` : ''}`,
      )
    ).datos;
  },

  async recorrido(expedienteId: string): Promise<RecorridoExpediente> {
    return (
      await solicitar<RecorridoExpediente>(
        'GET',
        `/derivacion/expedientes/${expedienteId}/recorrido`,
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

  /** Devuelve una derivación vigente con un motivo obligatorio (T144; FR-019 a FR-022). */
  async devolver(
    derivacionId: string,
    claveIdempotencia: string,
    cuerpo: { motivo: string },
  ): Promise<ResultadoDerivacion> {
    return (
      await solicitar<ResultadoDerivacion>(
        'POST',
        `/derivacion/derivaciones/${derivacionId}/devolucion`,
        { cuerpo, cabeceras: { 'Idempotency-Key': claveIdempotencia } },
      )
    ).datos;
  },

  subirDocumento(archivo: File): Promise<AdjuntoTemporal> {
    return subirArchivo({ url: '/api/v1/derivacion/adjuntos', archivo });
  },
};
