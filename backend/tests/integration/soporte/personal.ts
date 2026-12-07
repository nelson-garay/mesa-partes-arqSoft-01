// Ayudas de las pruebas del personal de Recepción (002, historias 2 y 3): inicio de sesión del
// operador y las llamadas a /recepcion/*, con la cookie de sesión y las cabeceras CSRF.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Express } from 'express';
import { CSRF, cookieDe, crearUsuarioDePrueba, iniciarSesion } from './aplicacion.js';
import type { BaseDePruebas } from './base-de-datos.js';

export const API_PERSONAL = '/api/v1/recepcion';
export const CLAVE_DEL_PERSONAL = 'una frase larga para el personal';

export interface SesionDePersonal {
  app: Express;
  cookie: string;
  usuarioId: string;
  nombreUsuario: string;
}

let n = 0;

/** Crea un usuario con ese rol e inicia su sesión. */
export async function sesionDe(
  base: BaseDePruebas,
  app: Express,
  rol = 'OPERADOR_MESA_PARTES',
): Promise<SesionDePersonal> {
  n += 1;
  const nombreUsuario = `personal.${rol.toLowerCase()}.${n}.${Date.now()}`.slice(0, 60);
  const usuarioId = await crearUsuarioDePrueba(base, {
    nombreUsuario,
    contrasena: CLAVE_DEL_PERSONAL,
    rol,
  });
  const cookie = cookieDe(await iniciarSesion(app, nombreUsuario, CLAVE_DEL_PERSONAL));
  return { app, cookie, usuarioId, nombreUsuario };
}

export const conSesion = (s: SesionDePersonal, r: request.Test) => r.set('Cookie', s.cookie);

export function subirAdjuntoPersonal(
  s: SesionDePersonal,
  clase: 'SOLICITUD' | 'DOCUMENTO' | 'VOUCHER' | 'DIGITALIZADO',
  contenido: Buffer,
  nombre = 'escaneo.pdf',
) {
  return conSesion(
    s,
    request(s.app)
      .post(`${API_PERSONAL}/adjuntos`)
      .set(CSRF)
      .field('clase', clase)
      .attach('archivo', contenido, nombre),
  );
}

export const administradoPresencial = (extra: object = {}) => ({
  tipoDocumento: 'DNI',
  numeroDocumento: '45678912',
  nombres: 'Luis',
  apellidos: 'Huamán Torres',
  aceptaTratamientoDatos: true,
  ...extra,
});

export function registrarPresencial(
  s: SesionDePersonal,
  cuerpo: object,
  idempotencia: string | null = randomUUID(),
) {
  const peticion = conSesion(s, request(s.app).post(`${API_PERSONAL}/expedientes`).set(CSRF));
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  return peticion.send(cuerpo);
}

/** Respuestas binarias (PDF o archivos) como Buffer; los errores problem+json siguen en JSON. */
const comoBuffer = (peticion: request.Test) =>
  peticion.buffer(true).parse((res, cb) => {
    const trozos: Buffer[] = [];
    res.on('data', (t: Buffer) => trozos.push(t));
    res.on('end', () => {
      const todo = Buffer.concat(trozos);
      const esJson = String(res.headers['content-type'] ?? '').includes('json');
      cb(null, esJson ? (JSON.parse(todo.toString('utf8')) as object) : todo);
    });
  });

export const reimprimirCargo = (s: SesionDePersonal, id: string) =>
  comoBuffer(conSesion(s, request(s.app).get(`${API_PERSONAL}/expedientes/${id}/cargo`)));

export const imprimirCargoConClave = (s: SesionDePersonal, id: string, claveConsulta: string) =>
  comoBuffer(
    conSesion(
      s,
      request(s.app)
        .post(`${API_PERSONAL}/expedientes/${id}/cargo`)
        .set(CSRF)
        .send({ claveConsulta }),
    ),
  );

export const descargarDocumento = (s: SesionDePersonal, id: string, documentoId: string) =>
  comoBuffer(
    conSesion(s, request(s.app).get(`${API_PERSONAL}/expedientes/${id}/documentos/${documentoId}`)),
  );

export const listarBandeja = (
  s: SesionDePersonal,
  consulta: Record<string, string | number> = {},
) => conSesion(s, request(s.app).get(`${API_PERSONAL}/expedientes`).query(consulta));

export const detalleExpediente = (s: SesionDePersonal, id: string) =>
  conSesion(s, request(s.app).get(`${API_PERSONAL}/expedientes/${id}`));

export const marcarRevisado = (s: SesionDePersonal, id: string) =>
  conSesion(s, request(s.app).post(`${API_PERSONAL}/expedientes/${id}/revision`).set(CSRF));

export const reenviarEnvio = (s: SesionDePersonal, id: string, envioId: string) =>
  conSesion(
    s,
    request(s.app)
      .post(`${API_PERSONAL}/expedientes/${id}/notificaciones/${envioId}/reenvio`)
      .set(CSRF),
  );
