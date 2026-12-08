// Ayudas de las pruebas del portal público (002, Fase 3): el recorrido pedir código → confirmar →
// subir adjuntos → presentar, por HTTP y con el código leído en Mailpit.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import type { Express } from 'express';
import { CSRF, ipNueva } from './aplicacion.js';
import type { MailpitDePruebas } from './correo.js';

export const API = '/api/v1/publico';

export interface ClienteDelPortal {
  app: Express;
  mailpit: MailpitDePruebas;
}

/** Una IP propia por llamada, para que los límites por IP no interfieran entre pruebas. */
export const conIp = (r: request.Test, ip = ipNueva()) => r.set('X-Forwarded-For', ip);

export function pedirCodigo(c: ClienteDelPortal, correo: string, ip?: string) {
  return conIp(request(c.app).post(`${API}/verificaciones-correo`).set(CSRF).send({ correo }), ip);
}

export function confirmarCodigo(c: ClienteDelPortal, id: string, codigo: string, ip?: string) {
  return conIp(
    request(c.app)
      .post(`${API}/verificaciones-correo/${id}/confirmacion`)
      .set(CSRF)
      .send({ codigoVerificacion: codigo }),
    ip,
  );
}

/** El código de 6 dígitos del correo MÁS RECIENTE que Mailpit recibió para ese destinatario. */
export async function leerCodigo(mailpit: MailpitDePruebas, correo: string): Promise<string> {
  const mensaje = await mailpit.esperarMensaje(correo, (m) =>
    /c[oó]digo de verificaci[oó]n/i.test(m.Subject),
  );
  const coincidencia = /\b(\d{6})\b/.exec(mensaje.Text);
  if (!coincidencia?.[1]) throw new Error('El correo no trae un código de 6 dígitos');
  return coincidencia[1];
}

/** Pide y confirma un código; devuelve el id de la verificación y el token de envío. */
export async function obtenerToken(c: ClienteDelPortal, correo: string) {
  await c.mailpit.borrarMensajes();
  const pedido = await pedirCodigo(c, correo);
  if (pedido.status !== 202) throw new Error(`Pedir el código respondió ${pedido.status}`);
  const codigo = await leerCodigo(c.mailpit, correo);
  const confirmacion = await confirmarCodigo(c, pedido.body.id as string, codigo);
  if (confirmacion.status !== 200) {
    throw new Error(
      `Confirmar respondió ${confirmacion.status}: ${JSON.stringify(confirmacion.body)}`,
    );
  }
  return { id: pedido.body.id as string, tokenEnvio: confirmacion.body.tokenEnvio as string };
}

export function subirAdjunto(
  c: ClienteDelPortal,
  tokenEnvio: string,
  clase: 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER',
  contenido: Buffer,
  nombre = 'documento.pdf',
  ip?: string,
) {
  return conIp(
    request(c.app)
      .post(`${API}/adjuntos`)
      .set(CSRF)
      .set('X-Token-Envio', tokenEnvio)
      .field('clase', clase)
      .attach('archivo', contenido, nombre),
    ip,
  );
}

export const administradoDePrueba = (correo?: string) => ({
  tipoDocumento: 'DNI',
  numeroDocumento: '12345678',
  nombres: 'Ana María',
  apellidos: 'Quispe Huamán',
  ...(correo ? { correo } : {}),
});

export function presentar(
  c: ClienteDelPortal,
  tokenEnvio: string,
  cuerpo: object,
  idempotencia: string | null = randomUUID(),
  ip?: string,
) {
  const peticion = request(c.app)
    .post(`${API}/expedientes`)
    .set(CSRF)
    .set('X-Token-Envio', tokenEnvio);
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  return conIp(peticion.send(cuerpo), ip);
}

export function descargarCargo(
  c: ClienteDelPortal,
  id: string,
  claveConsulta: string,
  ip?: string,
) {
  return conIp(
    request(c.app)
      .post(`${API}/expedientes/${id}/cargo`)
      .set(CSRF)
      .buffer(true)
      .parse((res, cb) => {
        const trozos: Buffer[] = [];
        res.on('data', (t: Buffer) => trozos.push(t));
        res.on('end', () => {
          const todo = Buffer.concat(trozos);
          // El PDF llega como Buffer; los errores (problem+json) siguen siendo JSON.
          const esJson = String(res.headers['content-type'] ?? '').includes('json');
          cb(null, esJson ? (JSON.parse(todo.toString('utf8')) as object) : todo);
        });
      })
      .send({ claveConsulta }),
    ip,
  );
}

/** Configuración común: el aviso de datos sale del archivo de config/ del repositorio. */
export const AVISO_RUTA_PRUEBAS = path.resolve('config/aviso-finalidad-datos.txt');
