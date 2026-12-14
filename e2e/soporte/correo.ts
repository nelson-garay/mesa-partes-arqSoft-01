// Lectura del correo de PRUEBAS en las end-to-end (T010, research D7, ADR-013).
// El sistema se levanta con docker-compose.pruebas.yml, que envía todo el correo a Mailpit; su
// API HTTP queda en http://127.0.0.1:8025 (solo en esta máquina). No se usa "localhost" para no
// depender de que resuelva a IPv4.
//
// Convención con las plantillas de correo (T070): el asunto del código de verificación contiene
// "código de verificación", y el del cargo, "cargo de recepción".

const API = process.env.MAILPIT_API ?? 'http://127.0.0.1:8025/api/v1';

interface ResumenMensaje {
  ID: string;
  To: Array<{ Address: string }>;
  Subject: string;
  Created: string;
}

interface MensajeMailpit extends ResumenMensaje {
  Text: string;
  Attachments: Array<{ PartID: string; FileName: string; ContentType: string }>;
}

const ASUNTO_CODIGO = /c[oó]digo de verificaci[oó]n/i;
const ASUNTO_CARGO = /cargo de recepci[oó]n/i;
const ASUNTO_AVISO = /respuesta a su expediente/i;
const ASUNTO_OBSERVACION = /tiene una observaci[oó]n/i;

async function pedirJson<T>(url: string): Promise<T> {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`Mailpit respondió ${respuesta.status} en ${url}`);
  return (await respuesta.json()) as T;
}

/**
 * Espera el mensaje MÁS RECIENTE para `correo` cuyo asunto cumpla `asunto` y lo devuelve
 * completo. Mailpit lista del más reciente al más antiguo.
 */
async function esperarMensaje(
  correo: string,
  asunto: RegExp,
  limiteMs: number,
): Promise<MensajeMailpit> {
  const buscado = correo.toLowerCase();
  const fin = Date.now() + limiteMs;
  while (Date.now() < fin) {
    const { messages } = await pedirJson<{ messages: ResumenMensaje[] }>(
      `${API}/messages?limit=200`,
    );
    const encontrado = messages.find(
      (m) => asunto.test(m.Subject) && m.To.some((d) => d.Address.toLowerCase() === buscado),
    );
    if (encontrado) return pedirJson<MensajeMailpit>(`${API}/message/${encontrado.ID}`);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No llegó a Mailpit un correo "${asunto.source}" para ${correo}`);
}

/** Lee el código de verificación de 6 dígitos del último correo de código enviado a `correo`. */
export async function leerCodigo(correo: string, limiteMs = 15_000): Promise<string> {
  const mensaje = await esperarMensaje(correo, ASUNTO_CODIGO, limiteMs);
  const coincidencia = /\b(\d{6})\b/.exec(mensaje.Text);
  if (!coincidencia?.[1]) throw new Error(`El correo de código para ${correo} no trae 6 dígitos`);
  return coincidencia[1];
}

/** Datos del último correo con el cargo enviado a `correo`. */
export interface CorreoDeCargo {
  asunto: string;
  texto: string;
  /** El PDF del cargo, o null si el correo salió sin adjunto (research D3). */
  pdf: Buffer | null;
}

export async function leerCargo(correo: string, limiteMs = 30_000): Promise<CorreoDeCargo> {
  const mensaje = await esperarMensaje(correo, ASUNTO_CARGO, limiteMs);
  const adjunto = mensaje.Attachments.find((a) => a.ContentType === 'application/pdf');
  let pdf: Buffer | null = null;
  if (adjunto) {
    const respuesta = await fetch(`${API}/message/${mensaje.ID}/part/${adjunto.PartID}`);
    if (!respuesta.ok) throw new Error(`Mailpit respondió ${respuesta.status} al adjunto`);
    pdf = Buffer.from(await respuesta.arrayBuffer());
  }
  return { asunto: mensaje.Subject, texto: mensaje.Text, pdf };
}

/** Borra todos los mensajes de Mailpit (para empezar una prueba sin correos viejos). */
export async function borrarCorreos(): Promise<void> {
  const respuesta = await fetch(`${API}/messages`, { method: 'DELETE' });
  if (!respuesta.ok) throw new Error(`Mailpit respondió ${respuesta.status} al borrar`);
}

/** Datos del último aviso de respuesta (005) enviado a `correo`. */
export async function leerAvisoDeRespuesta(
  correo: string,
  limiteMs = 30_000,
): Promise<{ asunto: string; texto: string }> {
  const mensaje = await esperarMensaje(correo, ASUNTO_AVISO, limiteMs);
  return { asunto: mensaje.Subject, texto: mensaje.Text };
}

/** Datos del último aviso de observación (004) enviado a `correo`. */
export async function leerAvisoDeObservacion(
  correo: string,
  limiteMs = 30_000,
): Promise<{ asunto: string; texto: string }> {
  const mensaje = await esperarMensaje(correo, ASUNTO_OBSERVACION, limiteMs);
  return { asunto: mensaje.Subject, texto: mensaje.Text };
}
