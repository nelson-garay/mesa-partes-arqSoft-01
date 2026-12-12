// Presentación de trámites VIRTUALES por la API pública (sin pasar por la pantalla), para preparar
// datos de las pruebas del personal. Va por Caddy, como un navegador: con las cabeceras CSRF.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { pdfValido } from './archivos.js';
import { leerCodigo } from './correo.js';

const ORIGEN = new URL(process.env.URL_BASE ?? 'https://localhost').origin;
const CABECERAS = { 'X-Requested-With': 'mesa-partes', Origin: ORIGEN };

export interface TramitePresentado {
  id: string;
  codigo: string;
  correo: string;
  /** La clave de consulta que recibe el administrado (005); solo se muestra una vez. */
  claveConsulta: string;
  nombreArchivo: string;
  contenido: Buffer;
}

async function ok<T>(
  respuesta: { ok(): boolean; status(): number; json(): Promise<T> },
  que: string,
) {
  if (!respuesta.ok()) throw new Error(`${que} respondió ${respuesta.status()}`);
  return respuesta.json();
}

/** Un ingreso fuera del catálogo ("Otro documento"). */
export interface FueraDelCatalogo {
  claseDocumento: string;
  asunto: string;
}

/** Código de verificación → token → un PDF → presentar. Devuelve el expediente creado. */
export async function presentarTramiteVirtual(
  api: APIRequestContext,
  tipo: string | FueraDelCatalogo,
  correo: string,
  nombres = 'Ana',
): Promise<TramitePresentado> {
  const pedido = await ok<{ id: string }>(
    await api.post('/api/v1/publico/verificaciones-correo', {
      headers: CABECERAS,
      data: { correo },
    }),
    'Pedir el código',
  );
  const codigo = await leerCodigo(correo);
  const { tokenEnvio } = await ok<{ tokenEnvio: string }>(
    await api.post(`/api/v1/publico/verificaciones-correo/${pedido.id}/confirmacion`, {
      headers: CABECERAS,
      data: { codigoVerificacion: codigo },
    }),
    'Confirmar el código',
  );
  const nombreArchivo = `solicitud-${randomUUID().slice(0, 8)}.pdf`;
  const contenido = pdfValido(nombreArchivo);
  const adjunto = await ok<{ id: string }>(
    await api.post('/api/v1/publico/adjuntos', {
      headers: { ...CABECERAS, 'X-Token-Envio': tokenEnvio },
      multipart: {
        clase: 'SOLICITUD',
        archivo: { name: nombreArchivo, mimeType: 'application/pdf', buffer: contenido },
      },
    }),
    'Subir el adjunto',
  );
  const presentado = await ok<{ id: string; codigo: string; claveConsulta: string }>(
    await api.post('/api/v1/publico/expedientes', {
      headers: { ...CABECERAS, 'X-Token-Envio': tokenEnvio, 'Idempotency-Key': randomUUID() },
      data: {
        ingreso: typeof tipo === 'string' ? { tipoTramiteId: tipo } : tipo,
        administrado: {
          tipoDocumento: 'DNI',
          numeroDocumento: String(60_000_000 + Math.floor(Math.random() * 9_999_999)),
          nombres,
          apellidos: 'Bandeja E2E',
          correo,
        },
        adjuntos: [adjunto.id],
      },
    }),
    'Presentar el trámite',
  );
  return {
    id: presentado.id,
    codigo: presentado.codigo,
    correo,
    claveConsulta: presentado.claveConsulta,
    nombreArchivo,
    contenido,
  };
}

/** El id de un tipo del catálogo público, por su nombre. */
export async function tipoIdPorNombre(api: APIRequestContext, nombre: string): Promise<string> {
  const tipos = await ok<Array<{ id: string; nombre: string }>>(
    await api.get('/api/v1/publico/tipos-tramite'),
    'Leer el catálogo',
  );
  const tipo = tipos.find((t) => t.nombre === nombre);
  if (!tipo) throw new Error(`El tipo "${nombre}" no está en el catálogo público`);
  return tipo.id;
}
