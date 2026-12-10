/**
 * Subida de un archivo con avance y descarga de un PDF, compartidas por el portal público y por
 * las pantallas del personal (research D10). Sin estado: quien llama decide la ruta, las
 * cabeceras y si se envía la cookie de sesión (el portal público no la envía, research D12).
 */
import { ErrorApi, leerCuerpo, type Problema } from './cliente';
import type { AdjuntoTemporal, ClaseAdjunto } from './publico';

export const sinConexion = () =>
  new ErrorApi(0, {
    status: 0,
    codigo: 'SIN_CONEXION',
    detail: 'No se pudo conectar con el servidor. Revise su conexión e intente nuevamente.',
  });

const problemaDe = (cuerpo: unknown, status: number): Problema =>
  cuerpo && typeof cuerpo === 'object' ? { ...(cuerpo as Problema), status } : { status };

/** Un archivo por petición, con el avance de la subida. */
export function subirArchivo(opciones: {
  url: string;
  cabeceras?: Record<string, string>;
  /** El documento de derivación (003) no la envía. */
  clase?: ClaseAdjunto;
  archivo: File;
  alAvanzar?: ((fraccion: number) => void) | undefined;
}): Promise<AdjuntoTemporal> {
  return new Promise((resolver, rechazar) => {
    const peticion = new XMLHttpRequest();
    peticion.open('POST', opciones.url);
    peticion.setRequestHeader('X-Requested-With', 'mesa-partes');
    for (const [clave, valor] of Object.entries(opciones.cabeceras ?? {})) {
      peticion.setRequestHeader(clave, valor);
    }
    peticion.setRequestHeader('Accept', 'application/json, application/problem+json');
    peticion.upload.onprogress = (e) => {
      if (e.lengthComputable) opciones.alAvanzar?.(e.loaded / e.total);
    };
    peticion.onerror = () => rechazar(sinConexion());
    peticion.onload = () => {
      // Caddy responde 413 sin cuerpo JSON: queda un Problema sin motivo, solo con el estado.
      const cuerpo = leerCuerpo(peticion.responseText);
      if (peticion.status >= 200 && peticion.status < 300) {
        resolver(cuerpo as AdjuntoTemporal);
        return;
      }
      rechazar(new ErrorApi(peticion.status, problemaDe(cuerpo, peticion.status)));
    };
    const datos = new FormData();
    if (opciones.clase) datos.append('clase', opciones.clase);
    datos.append('archivo', opciones.archivo, opciones.archivo.name);
    peticion.send(datos);
  });
}

/** Pide un PDF (o cualquier archivo) y lo devuelve como Blob; un error llega como ErrorApi. */
export async function pedirArchivo(
  metodo: 'GET' | 'POST',
  url: string,
  opciones: { cuerpo?: unknown; sinCredenciales?: boolean } = {},
): Promise<Blob> {
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      credentials: opciones.sinCredenciales ? 'omit' : 'include',
      headers: {
        'X-Requested-With': 'mesa-partes',
        Accept: '*/*, application/problem+json',
        ...(opciones.cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
    });
  } catch {
    throw sinConexion();
  }
  if (!respuesta.ok) {
    throw new ErrorApi(
      respuesta.status,
      problemaDe(leerCuerpo(await respuesta.text()), respuesta.status),
    );
  }
  return respuesta.blob();
}

/** Entrega el archivo al navegador (descarga). */
export function guardarArchivo(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}
