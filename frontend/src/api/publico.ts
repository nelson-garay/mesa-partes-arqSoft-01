/**
 * Llamadas al portal público /publico/* (contracts/openapi.yaml › Portal público; research D6, D8,
 * D10, D12). Sin sesión: no se envía la cookie del personal. El token de envío y la clave de
 * consulta viven SOLO en la memoria de la página: este módulo no guarda nada.
 */
import { ErrorApi, leerCuerpo, solicitar, type Problema } from './cliente';

export interface TipoTramitePublico {
  id: string;
  nombre: string;
  requisitos: string[];
  costo: string;
  gratuito: boolean;
  plazoDiasHabiles: number;
}

export interface AvisoDatos {
  texto: string;
  pendienteValidacion: boolean;
}

export type ClaseAdjunto = 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO';
export type ClaseDocumento = 'OFICIO' | 'DOCUMENTO_EXTERNO' | 'DENUNCIA' | 'OTRO';
export type TipoDocumentoIdentidad = 'DNI' | 'CE' | 'PASAPORTE';

export const NOMBRES_DE_CLASE_DOCUMENTO: Record<ClaseDocumento, string> = {
  OFICIO: 'Oficio',
  DOCUMENTO_EXTERNO: 'Documento externo',
  DENUNCIA: 'Denuncia',
  OTRO: 'Otro',
};

export interface AdjuntoTemporal {
  id: string;
  clase: ClaseAdjunto;
  nombre: string;
  tipo: 'application/pdf' | 'application/zip';
  tamanoBytes: number;
  huella: string;
  expiraEn: string;
}

export interface DocumentoRecibido {
  id: string;
  clase: ClaseAdjunto;
  nombre: string;
  tipo: 'application/pdf' | 'application/zip';
  tamanoBytes: number;
  huella: string;
  incorporadoEn: string;
}

export interface CondicionesCongeladas {
  condicionId: string;
  numeroVersion: number;
  nombreTipo: string;
  requisitos: string[];
  costo: string;
  gratuito: boolean;
  plazoDiasHabiles: number;
}

export interface Cargo {
  id: string;
  codigo: string;
  canal: 'VIRTUAL' | 'PRESENCIAL';
  recibidoEn: string;
  fechaPresentacion: string;
  condiciones?: CondicionesCongeladas | undefined;
  claseDocumento?: ClaseDocumento | undefined;
  asunto?: string | undefined;
  administrado: string;
  documentos: DocumentoRecibido[];
  sinVoucher: boolean;
}

export type RegistroConClave = Cargo & { claveConsulta: string };

export interface PresentacionVirtual {
  ingreso: { tipoTramiteId: string } | { claseDocumento: ClaseDocumento; asunto: string };
  administrado: {
    tipoDocumento: TipoDocumentoIdentidad;
    numeroDocumento: string;
    nombres: string;
    apellidos: string;
    telefono?: string;
    entidad?: { razonSocial: string; ruc: string };
    aceptaTratamientoDatos?: boolean;
  };
  adjuntos: string[];
}

const BASE = '/api/v1/publico';
const sinConexion = () =>
  new ErrorApi(0, {
    status: 0,
    codigo: 'SIN_CONEXION',
    detail: 'No se pudo conectar con el servidor. Revise su conexión e intente nuevamente.',
  });

export const apiPublico = {
  async aviso(): Promise<AvisoDatos> {
    return (await solicitar<AvisoDatos>('GET', '/publico/aviso-datos', { sinCredenciales: true }))
      .datos;
  },

  async tipos(): Promise<TipoTramitePublico[]> {
    return (
      await solicitar<TipoTramitePublico[]>('GET', '/publico/tipos-tramite', {
        sinCredenciales: true,
      })
    ).datos;
  },

  async pedirCodigo(correo: string): Promise<{ id: string; codigoExpiraEn: string }> {
    return (
      await solicitar<{ id: string; codigoExpiraEn: string }>(
        'POST',
        '/publico/verificaciones-correo',
        {
          cuerpo: { correo },
          sinCredenciales: true,
        },
      )
    ).datos;
  },

  async confirmarCodigo(
    id: string,
    codigo: string,
  ): Promise<{ tokenEnvio: string; tokenExpiraEn: string }> {
    return (
      await solicitar<{ tokenEnvio: string; tokenExpiraEn: string }>(
        'POST',
        `/publico/verificaciones-correo/${id}/confirmacion`,
        { cuerpo: { codigoVerificacion: codigo }, sinCredenciales: true },
      )
    ).datos;
  },

  /** Un archivo por petición, con el avance de la subida (research D10). */
  subirAdjunto(
    token: string,
    clase: Exclude<ClaseAdjunto, 'DIGITALIZADO'>,
    archivo: File,
    alAvanzar?: (fraccion: number) => void,
  ): Promise<AdjuntoTemporal> {
    return new Promise((resolver, rechazar) => {
      const peticion = new XMLHttpRequest();
      peticion.open('POST', `${BASE}/adjuntos`);
      peticion.setRequestHeader('X-Requested-With', 'mesa-partes');
      peticion.setRequestHeader('X-Token-Envio', token);
      peticion.setRequestHeader('Accept', 'application/json, application/problem+json');
      peticion.upload.onprogress = (e) => {
        if (e.lengthComputable) alAvanzar?.(e.loaded / e.total);
      };
      peticion.onerror = () => rechazar(sinConexion());
      peticion.onload = () => {
        // Caddy responde 413 sin cuerpo JSON: queda un Problema sin motivo, solo con el estado.
        const cuerpo = leerCuerpo(peticion.responseText);
        if (peticion.status >= 200 && peticion.status < 300) {
          resolver(cuerpo as AdjuntoTemporal);
          return;
        }
        const problema =
          cuerpo && typeof cuerpo === 'object' ? (cuerpo as Problema) : { status: peticion.status };
        rechazar(new ErrorApi(peticion.status, { ...problema, status: peticion.status }));
      };
      const datos = new FormData();
      datos.append('clase', clase);
      datos.append('archivo', archivo, archivo.name);
      peticion.send(datos);
    });
  },

  async presentar(
    token: string,
    claveIdempotencia: string,
    cuerpo: PresentacionVirtual,
  ): Promise<Cargo & { claveConsulta?: string }> {
    return (
      await solicitar<Cargo & { claveConsulta?: string }>('POST', '/publico/expedientes', {
        cuerpo,
        cabeceras: { 'X-Token-Envio': token, 'Idempotency-Key': claveIdempotencia },
        sinCredenciales: true,
      })
    ).datos;
  },

  /** El cargo en PDF, con la clave de consulta. */
  async descargarCargo(id: string, claveConsulta: string): Promise<Blob> {
    let respuesta: Response;
    try {
      respuesta = await fetch(`${BASE}/expedientes/${id}/cargo`, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'mesa-partes',
          Accept: 'application/pdf, application/problem+json',
        },
        body: JSON.stringify({ claveConsulta }),
      });
    } catch {
      throw sinConexion();
    }
    if (!respuesta.ok) {
      const cuerpo = leerCuerpo(await respuesta.text());
      const problema =
        cuerpo && typeof cuerpo === 'object' ? (cuerpo as Problema) : { status: respuesta.status };
      throw new ErrorApi(respuesta.status, { ...problema, status: respuesta.status });
    }
    return respuesta.blob();
  },
};
