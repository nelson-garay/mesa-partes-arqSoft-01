/**
 * Cliente HTTP de la API /api/v1 (T066).
 * - Envía la cookie de sesión (`credentials: 'include'`) y la cabecera X-Requested-With que exige
 *   la protección CSRF; el navegador agrega Origin por su cuenta.
 * - Envía If-Match con la versión (ETag) cuando se modifica un registro con bloqueo optimista.
 * - Convierte las respuestas problem+json (RFC 9457) en ErrorApi.
 */

export interface Problema {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  codigo?: string;
  errores?: Array<{ campo: string; mensaje: string }>;
  motivos?: string[];
  minimo?: number;
  /** 409 DERIVACION_CAMBIO_ESTADO (003): el estado en que quedó la derivación. */
  estadoActual?: string;
  [extra: string]: unknown;
}

export class ErrorApi extends Error {
  constructor(
    readonly status: number,
    readonly problema: Problema,
  ) {
    super(problema.detail ?? problema.title ?? `Error ${status}`);
    this.name = 'ErrorApi';
  }
}

export interface Respuesta<T> {
  datos: T;
  /** Versión del registro (cabecera ETag), para enviarla luego en If-Match. */
  etag: string | null;
}

export interface OpcionesPeticion {
  cuerpo?: unknown;
  ifMatch?: string;
  /** Cabeceras propias de la ruta (p. ej., X-Token-Envio e Idempotency-Key del portal). */
  cabeceras?: Record<string, string>;
  /** El portal público no envía la cookie del personal (research D12). */
  sinCredenciales?: boolean;
}

/** Interpreta el cuerpo como JSON; uno que no lo es (p. ej., el 413 de Caddy) queda sin cuerpo. */
export function leerCuerpo(texto: string): unknown {
  if (texto === '') return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

const BASE = '/api/v1';

export async function solicitar<T = void>(
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ruta: string,
  opciones: OpcionesPeticion = {},
): Promise<Respuesta<T>> {
  const cabeceras: Record<string, string> = {
    Accept: 'application/json, application/problem+json',
    'X-Requested-With': 'mesa-partes',
  };
  if (opciones.cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  if (opciones.ifMatch) cabeceras['If-Match'] = opciones.ifMatch;
  Object.assign(cabeceras, opciones.cabeceras);

  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      credentials: opciones.sinCredenciales ? 'omit' : 'include',
      headers: cabeceras,
      body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
    });
  } catch {
    throw new ErrorApi(0, {
      status: 0,
      codigo: 'SIN_CONEXION',
      detail: 'No se pudo conectar con el servidor. Revise su conexión e intente nuevamente.',
    });
  }

  return leerRespuesta<T>(respuesta);
}

async function leerRespuesta<T>(respuesta: Response): Promise<Respuesta<T>> {
  const texto = await respuesta.text();
  const cuerpo = leerCuerpo(texto);
  if (!respuesta.ok) {
    const problema =
      cuerpo && typeof cuerpo === 'object' ? (cuerpo as Problema) : { status: respuesta.status };
    throw new ErrorApi(respuesta.status, { ...problema, status: respuesta.status });
  }
  return { datos: cuerpo as T, etag: respuesta.headers.get('ETag') };
}

export interface OpcionesFormulario {
  /** Cabeceras propias de la ruta (p. ej., la Idempotency-Key de la subsanación). */
  cabeceras?: Record<string, string>;
  /** El portal público no envía la cookie del personal (research D12). */
  sinCredenciales?: boolean;
}

/**
 * Envía un `FormData` por POST (004, ADR-025). No fija `Content-Type`: el navegador pone el tipo
 * `multipart/form-data` con su frontera. El orden de los campos es el de `append`.
 */
export async function enviarFormulario<T = void>(
  ruta: string,
  datos: FormData,
  opciones: OpcionesFormulario = {},
): Promise<Respuesta<T>> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}${ruta}`, {
      method: 'POST',
      credentials: opciones.sinCredenciales ? 'omit' : 'include',
      headers: {
        Accept: 'application/json, application/problem+json',
        'X-Requested-With': 'mesa-partes',
        ...opciones.cabeceras,
      },
      body: datos,
    });
  } catch {
    throw new ErrorApi(0, {
      status: 0,
      codigo: 'SIN_CONEXION',
      detail: 'No se pudo conectar con el servidor. Revise su conexión e intente nuevamente.',
    });
  }
  return leerRespuesta<T>(respuesta);
}
