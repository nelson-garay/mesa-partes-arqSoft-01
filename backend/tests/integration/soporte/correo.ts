// Ayuda para las pruebas de integración que envían correo (T009, research D7, ADR-013):
// levanta Mailpit, un servidor SMTP de PRUEBAS que guarda los mensajes sin entregarlos, y lee
// los mensajes por su API HTTP.
//
// La imagen se toma de docker-compose.pruebas.yml, para que la integración, las E2E y el
// desarrollo usen exactamente la misma versión de Mailpit.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { parse } from 'yaml';

const PUERTO_SMTP = 1025;
const PUERTO_HTTP = 8025;

/** Imagen de Mailpit declarada en docker-compose.pruebas.yml (p. ej., axllent/mailpit:v1.34.1). */
export function imagenMailpit(): string {
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  const archivo = path.resolve(aqui, '../../../../docker-compose.pruebas.yml');
  const compose = parse(readFileSync(archivo, 'utf8')) as {
    services?: { mailpit?: { image?: string } };
  };
  const imagen = compose.services?.mailpit?.image;
  if (!imagen) throw new Error(`No se encontró services.mailpit.image en ${archivo}`);
  return imagen;
}

export interface OpcionesMailpit {
  /**
   * Exige autenticación SMTP con estas credenciales (`MP_SMTP_AUTH`). Sirve para probar una
   * clave errónea: el envío falla con 535 (research D7, causa CONFIGURACION).
   */
  autenticacion?: { usuario: string; clave: string };
  /**
   * Solo acepta los destinatarios que cumplen esta expresión regular
   * (`MP_SMTP_ALLOWED_RECIPIENTS`); los demás se rechazan en `RCPT TO` (causa DESTINATARIO).
   */
  destinatariosPermitidos?: string;
}

export interface DireccionMailpit {
  Address: string;
  Name: string;
}

/** Resumen de un mensaje en la lista de Mailpit. */
export interface ResumenMensaje {
  ID: string;
  To: DireccionMailpit[];
  Subject: string;
  Attachments: number;
  Created: string;
}

/** Mensaje completo de Mailpit. */
export interface MensajeMailpit {
  ID: string;
  To: DireccionMailpit[];
  Subject: string;
  Text: string;
  HTML: string;
  Attachments: Array<{ PartID: string; FileName: string; ContentType: string; Size: number }>;
}

export interface AdjuntoMailpit {
  nombre: string;
  tipo: string;
  contenido: Buffer;
}

export interface MailpitDePruebas {
  contenedor: StartedTestContainer;
  /** Para el adaptador SMTP del backend. */
  smtp: { servidor: string; puerto: number };
  /** Base de la API HTTP de Mailpit, p. ej. http://localhost:32768/api/v1 */
  api: string;
  /** Lista los mensajes, del más reciente al más antiguo. */
  mensajes(): Promise<ResumenMensaje[]>;
  /**
   * Espera hasta que llegue un mensaje para `destinatario` que cumpla `filtro` y lo devuelve
   * completo. Falla al pasar `limiteMs`.
   */
  esperarMensaje(
    destinatario: string,
    filtro?: (m: MensajeMailpit) => boolean,
    limiteMs?: number,
  ): Promise<MensajeMailpit>;
  /** Descarga los adjuntos de un mensaje (p. ej., el cargo en PDF). */
  adjuntosDe(mensaje: MensajeMailpit): Promise<AdjuntoMailpit[]>;
  /** Borra todos los mensajes (para aislar una prueba de la anterior). */
  borrarMensajes(): Promise<void>;
  detener(): Promise<void>;
}

async function pedirJson<T>(url: string): Promise<T> {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`Mailpit respondió ${respuesta.status} en ${url}`);
  return (await respuesta.json()) as T;
}

export async function iniciarMailpit(opciones: OpcionesMailpit = {}): Promise<MailpitDePruebas> {
  const entorno: Record<string, string> = { TZ: 'America/Lima' };
  if (opciones.autenticacion) {
    entorno.MP_SMTP_AUTH = `${opciones.autenticacion.usuario}:${opciones.autenticacion.clave}`;
    // Sin TLS en las pruebas: Mailpit exige permitir explícitamente la autenticación en claro.
    entorno.MP_SMTP_AUTH_ALLOW_INSECURE = 'true';
  }
  if (opciones.destinatariosPermitidos) {
    entorno.MP_SMTP_ALLOWED_RECIPIENTS = opciones.destinatariosPermitidos;
  }

  const contenedor = await new GenericContainer(imagenMailpit())
    .withEnvironment(entorno)
    .withExposedPorts(PUERTO_SMTP, PUERTO_HTTP)
    .withWaitStrategy(Wait.forHttp('/readyz', PUERTO_HTTP).forStatusCode(200))
    .start();

  const servidor = contenedor.getHost();
  const api = `http://${servidor}:${contenedor.getMappedPort(PUERTO_HTTP)}/api/v1`;

  const mensajes = async () =>
    (await pedirJson<{ messages: ResumenMensaje[] }>(`${api}/messages?limit=200`)).messages;

  const obtener = (id: string) => pedirJson<MensajeMailpit>(`${api}/message/${id}`);

  return {
    contenedor,
    smtp: { servidor, puerto: contenedor.getMappedPort(PUERTO_SMTP) },
    api,
    mensajes,

    async esperarMensaje(destinatario, filtro = () => true, limiteMs = 15_000) {
      const buscado = destinatario.toLowerCase();
      const fin = Date.now() + limiteMs;
      while (Date.now() < fin) {
        for (const resumen of await mensajes()) {
          if (!resumen.To.some((d) => d.Address.toLowerCase() === buscado)) continue;
          const completo = await obtener(resumen.ID);
          if (filtro(completo)) return completo;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error(`No llegó a Mailpit un mensaje para ${destinatario} en ${limiteMs} ms`);
    },

    async adjuntosDe(mensaje) {
      return Promise.all(
        mensaje.Attachments.map(async (a) => {
          const respuesta = await fetch(`${api}/message/${mensaje.ID}/part/${a.PartID}`);
          if (!respuesta.ok) throw new Error(`Mailpit respondió ${respuesta.status} al adjunto`);
          return {
            nombre: a.FileName,
            tipo: a.ContentType,
            contenido: Buffer.from(await respuesta.arrayBuffer()),
          };
        }),
      );
    },

    async borrarMensajes() {
      const respuesta = await fetch(`${api}/messages`, { method: 'DELETE' });
      if (!respuesta.ok) throw new Error(`Mailpit respondió ${respuesta.status} al borrar`);
    },

    async detener() {
      await contenedor.stop();
    },
  };
}
