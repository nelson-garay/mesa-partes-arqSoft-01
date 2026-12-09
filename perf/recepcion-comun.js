// Apoyo común de las pruebas k6 de Recepción (T107, T108; SC-008).
//   MAILPIT_API  API HTTP de Mailpit, de donde se lee el código de verificación
//                (por defecto http://127.0.0.1:8025/api/v1; con k6 dentro de la red de Compose,
//                http://mailpit:8025/api/v1). Mailpit solo existe con docker-compose.pruebas.yml.
// Sin credenciales en el código: las de los administradores y los operadores salen de
// perf/credenciales.json (lo escribe `sembrar-perf` y no se versiona).
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { BASE, CABECERAS, CREDENCIALES } from './comun.js';

export const MAILPIT = (__ENV.MAILPIT_API || 'http://127.0.0.1:8025/api/v1').replace(/\/+$/, '');

/**
 * Opciones de una petición con su nombre y su etiqueta `subida` ("no" salvo en las subidas
 * (que usan `subidaMultipart`), "n/a" para Mailpit): el umbral de SC-008 mide solo `subida:no`.
 */
export function peticion(nombre, subida = 'no', headers = {}) {
  return { headers: { ...CABECERAS, ...headers }, tags: { name: nombre, subida } };
}

/**
 * Opciones de una subida de archivo (etiqueta `subida:si`). No usa `peticion`, que pone
 * `Content-Type: application/json`: la petición no debe llevar ningún `Content-Type`, para que
 * k6 ponga `multipart/form-data` con su `boundary` al recibir un cuerpo con `http.file`.
 */
export function subidaMultipart(nombre, headers = {}) {
  const { 'Content-Type': _json, ...comunes } = CABECERAS;
  return { headers: { ...comunes, ...headers }, tags: { name: nombre, subida: 'si' } };
}

/** Identificador aleatorio con forma de UUID v4 (para `Idempotency-Key`). */
export function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 0x3) | 0x8).toString(16);
  });
}

/** Número de documento (DNI) de 8 dígitos, distinto en cada llamada. */
export function dniAleatorio() {
  return String(10_000_000 + Math.floor(Math.random() * 89_999_999));
}

/**
 * Un PDF mínimo y válido (objetos 1 a 3 con su tabla xref) de unos 200 KB: el relleno son líneas
 * de comentario después de la cabecera, que los lectores de PDF ignoran. `variante` cambia los
 * bytes (y la huella) en cada envío.
 */
export function pdfDe200Kb(variante) {
  const cabecera = '%PDF-1.7\n';
  const relleno = `%${'x'.repeat(78)}\n`.repeat(2600);
  const cuerpos = [
    `<< /Type /Catalog /Pages 2 0 R /Variante (${variante}) >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>',
  ];
  let contenido = cabecera + relleno;
  const desplazamientos = [];
  cuerpos.forEach((cuerpo, i) => {
    desplazamientos.push(contenido.length);
    contenido += `${i + 1} 0 obj\n${cuerpo}\nendobj\n`;
  });
  const inicioXref = contenido.length;
  const xref = [
    'xref',
    `0 ${cuerpos.length + 1}`,
    '0000000000 65535 f ',
    ...desplazamientos.map((d) => `${String(d).padStart(10, '0')} 00000 n `),
  ].join('\n');
  return `${contenido}${xref}\ntrailer\n<< /Size ${cuerpos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;
}

/**
 * Inicia sesión como el administrador de las credenciales sembradas y registra un tipo de trámite
 * GRATUITO propio de esta corrida (nombre único). Devuelve su id. Se llama desde `setup()`.
 */
export function crearTipoGratuito(prefijo) {
  return crearTipo(prefijo, '0.00');
}

/**
 * Igual que `crearTipoGratuito`, pero el trámite tiene costo (15.50), así que su ingreso admite un
 * voucher (T186 de 003). Es el mismo código: solo cambia el costo.
 */
export function crearTipoConCosto(prefijo) {
  return crearTipo(prefijo, '15.50');
}

function crearTipo(prefijo, costo) {
  const cuenta = CREDENCIALES.administradores[0];
  const sesion = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    peticion('POST /sesion'),
  );
  if (!check(sesion, { 'administrador inició sesión 200': (r) => r.status === 200 })) {
    fail(`No se pudo iniciar sesión como administrador (${sesion.status})`);
  }
  const tipo = http.post(
    `${BASE}/api/v1/tipos-tramite`,
    JSON.stringify({
      nombre: `${prefijo} ${Date.now().toString(36)}`,
      requisitos: [],
      costo,
      plazoDiasHabiles: 5,
      areaDestinoId: CREDENCIALES.areaId,
    }),
    peticion('POST /tipos-tramite'),
  );
  if (!check(tipo, { 'tipo de trámite creado 201': (r) => r.status === 201 })) {
    fail(`No se pudo registrar el tipo de trámite de la prueba (${tipo.status})`);
  }
  return tipo.json('id');
}

/** Espera en Mailpit el correo del código para `correo` y devuelve sus 6 dígitos. */
export function leerCodigo(correo) {
  const marca = { tags: { name: 'Mailpit', subida: 'n/a' } };
  for (let intento = 0; intento < 60; intento++) {
    const busqueda = http.get(
      `${MAILPIT}/search?query=${encodeURIComponent(`to:${correo}`)}&limit=1`,
      marca,
    );
    const mensajes = busqueda.status === 200 ? busqueda.json('messages') : [];
    if (mensajes && mensajes.length > 0) {
      const mensaje = http.get(`${MAILPIT}/message/${mensajes[0].ID}`, marca);
      const coincidencia = /\b(\d{6})\b/.exec(mensaje.json('Text') || '');
      if (coincidencia) return coincidencia[1];
    }
    sleep(0.25);
  }
  return null;
}
