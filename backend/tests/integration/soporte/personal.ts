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
  areaId?: string,
): Promise<SesionDePersonal> {
  n += 1;
  const nombreUsuario = `personal.${rol.toLowerCase()}.${n}.${Date.now()}`.slice(0, 60);
  const usuarioId = await crearUsuarioDePrueba(base, {
    nombreUsuario,
    contrasena: CLAVE_DEL_PERSONAL,
    rol,
    ...(areaId ? { areaId } : {}),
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
export const comoBuffer = (peticion: request.Test) =>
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

// ----------------------------------------------------------------------------- 003: Derivación

export const API_DERIVACION = '/api/v1/derivacion';

let areas = 0;
/** Un área activa nueva (o con el nombre indicado), insertada por SQL. */
export async function crearArea(base: BaseDePruebas, nombre?: string): Promise<string> {
  areas += 1;
  const { rows } = await base.superusuario.query<{ id: string }>(
    'INSERT INTO administracion.area (nombre) VALUES ($1) RETURNING id',
    [nombre ?? `Oficina de prueba ${areas} ${Date.now()}`],
  );
  return rows[0]!.id;
}

/** El área vigente del usuario (la de origen de lo que derive). */
export async function areaDe(base: BaseDePruebas, usuarioId: string): Promise<string> {
  const { rows } = await base.superusuario.query<{ area_id: string }>(
    `SELECT area_id FROM administracion.asignacion
      WHERE usuario_id = $1 ORDER BY vigente_desde DESC LIMIT 1`,
    [usuarioId],
  );
  return rows[0]!.area_id;
}

export interface DestinoDePrueba {
  areaId: string;
  finalidad?: 'ATENCION' | 'CONOCIMIENTO';
  indicaciones?: string;
}

export const prepararDerivacion = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(s, request(s.app).get(`${API_DERIVACION}/expedientes/${expedienteId}/preparacion`));

export function derivar(
  s: SesionDePersonal,
  expedienteId: string,
  destino: DestinoDePrueba,
  extra: Record<string, unknown> = {},
  idempotencia: string | null = randomUUID(),
) {
  const peticion = conSesion(
    s,
    request(s.app).post(`${API_DERIVACION}/expedientes/${expedienteId}/derivaciones`).set(CSRF),
  );
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  return peticion.send({
    destinos: [{ finalidad: 'ATENCION', indicaciones: 'Para su atención.', ...destino }],
    ...extra,
  });
}

export const subirAdjuntoDerivacion = (
  s: SesionDePersonal,
  contenido: Buffer,
  nombre = 'proveido.pdf',
) =>
  conSesion(
    s,
    request(s.app)
      .post(`${API_DERIVACION}/adjuntos`)
      .set(CSRF)
      .attach('archivo', contenido, nombre),
  );

/** Historia 2: bandeja del área, la derivación, el expediente y sus documentos. */
export const bandejaArea = (s: SesionDePersonal, consulta: Record<string, string | number> = {}) =>
  conSesion(s, request(s.app).get(`${API_DERIVACION}/bandeja`).query(consulta));

export const verDerivacion = (s: SesionDePersonal, derivacionId: string) =>
  conSesion(s, request(s.app).get(`${API_DERIVACION}/derivaciones/${derivacionId}`));

export const expedienteParaArea = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(s, request(s.app).get(`${API_DERIVACION}/expedientes/${expedienteId}`));

export const descargarDocumentoArea = (
  s: SesionDePersonal,
  expedienteId: string,
  documentoId: string,
) =>
  comoBuffer(
    conSesion(
      s,
      request(s.app).get(`${API_DERIVACION}/expedientes/${expedienteId}/documentos/${documentoId}`),
    ),
  );

export const descargarDocumentoDerivacion = (s: SesionDePersonal, operacionId: string) =>
  comoBuffer(
    conSesion(s, request(s.app).get(`${API_DERIVACION}/operaciones/${operacionId}/documento`)),
  );

export const confirmarRecepcion = (s: SesionDePersonal, derivacionId: string) =>
  conSesion(
    s,
    request(s.app).post(`${API_DERIVACION}/derivaciones/${derivacionId}/recepcion`).set(CSRF),
  );

/** Historia 3: derivar desde un área, lo enviado y el recorrido. */
export const derivarDesde = (
  s: SesionDePersonal,
  expedienteId: string,
  desdeDerivacionId: string,
  destino: DestinoDePrueba,
  extra: Record<string, unknown> = {},
  idempotencia: string | null = randomUUID(),
) => derivar(s, expedienteId, destino, { desdeDerivacionId, ...extra }, idempotencia);

export const enviadosArea = (s: SesionDePersonal, consulta: Record<string, string | number> = {}) =>
  conSesion(s, request(s.app).get(`${API_DERIVACION}/enviados`).query(consulta));

export const recorridoExpediente = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(s, request(s.app).get(`${API_DERIVACION}/expedientes/${expedienteId}/recorrido`));

export const devolver = (
  s: SesionDePersonal,
  derivacionId: string,
  motivo = 'No corresponde a esta área.',
  idempotencia = randomUUID(),
) =>
  conSesion(
    s,
    request(s.app)
      .post(`${API_DERIVACION}/derivaciones/${derivacionId}/devolucion`)
      .set(CSRF)
      .set('Idempotency-Key', idempotencia),
  ).send({ motivo });

// ----------------------------------------------------------------------------- 005: Respuestas

export const API_RESPUESTAS = '/api/v1/respuestas';

export const prepararRespuesta = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(s, request(s.app).get(`${API_RESPUESTAS}/expedientes/${expedienteId}/preparacion`));

export const subirAdjuntoRespuesta = (
  s: SesionDePersonal,
  contenido: Buffer,
  nombre = 'resolucion.pdf',
) =>
  conSesion(
    s,
    request(s.app)
      .post(`${API_RESPUESTAS}/adjuntos`)
      .set(CSRF)
      .attach('archivo', contenido, nombre),
  );

export function responder(
  s: SesionDePersonal,
  expedienteId: string,
  cuerpo: { texto?: string; adjuntos?: string[]; corrigeId?: string | null } = {},
  idempotencia: string | null = randomUUID(),
) {
  const peticion = conSesion(
    s,
    request(s.app).post(`${API_RESPUESTAS}/expedientes/${expedienteId}/respuestas`).set(CSRF),
  );
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  return peticion.send({ texto: 'Se atendió su solicitud.', ...cuerpo });
}

export const listarRespuestas = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(s, request(s.app).get(`${API_RESPUESTAS}/expedientes/${expedienteId}/respuestas`));

export const descargarDocumentoRespuesta = (
  s: SesionDePersonal,
  expedienteId: string,
  respuestaId: string,
  documentoId: string,
) =>
  comoBuffer(
    conSesion(
      s,
      request(s.app).get(
        `${API_RESPUESTAS}/expedientes/${expedienteId}/respuestas/${respuestaId}/documentos/${documentoId}`,
      ),
    ),
  );

// ----------------------------------------------------------------------------- 005: Archivo

export const prepararArchivo = (s: SesionDePersonal, expedienteId: string) =>
  conSesion(
    s,
    request(s.app).get(`${API_DERIVACION}/expedientes/${expedienteId}/archivo/preparacion`),
  );

export function archivar(
  s: SesionDePersonal,
  expedienteId: string,
  motivo = 'Trámite concluido.',
  idempotencia: string | null = randomUUID(),
) {
  const peticion = conSesion(
    s,
    request(s.app).post(`${API_DERIVACION}/expedientes/${expedienteId}/archivo`).set(CSRF),
  );
  if (idempotencia) peticion.set('Idempotency-Key', idempotencia);
  return peticion.send({ motivo });
}

export const archivadosArea = (
  s: SesionDePersonal,
  consulta: Record<string, string | number> = {},
) => conSesion(s, request(s.app).get(`${API_DERIVACION}/archivados`).query(consulta));
