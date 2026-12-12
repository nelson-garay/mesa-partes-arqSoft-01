// T104 — Respuestas, archivo y vista de archivados con 30 usuarios del personal a la vez durante
// 5 minutos (SC-011 de la 005):
//   10 operadores de Mesa de Partes: registran un ingreso, lo derivan al área de atención y listan
//                                    la vista de archivados (Mesa de Partes ve todos);
//   15 usuarios de área:             listan su bandeja, confirman la recepción de una derivación,
//                                    responden (texto y un PDF de unos 200 KB), y archivan algunos
//                                    de lo que ya respondieron; además listan sus archivados;
//    5 usuarios de Dirección:        listan su bandeja y la vista de archivados (solo ven donde
//                                    participaron; es una lectura de bajo costo).
//
//   k6 run perf/respuestas.k6.js
//
// Antes: el sistema levantado con perf/.env.k6 y `sembrar-perf`. Opcional, para dar volumen a la
// vista de archivados y a las bandejas: `perf/precargar-derivacion.sql` y luego
// `perf/precargar-respuestas.sql`.
//
// Umbral (SC-011: «el 95 % de las respuestas en 2 s o menos y sin errores»): p(95) ≤ 2000 ms sobre
// las peticiones etiquetadas `sc011:si` (responder, archivar y la vista de archivados, también una
// por una) y 0 % de errores inesperados. Registrar el ingreso, derivarlo, confirmar la recepción,
// subir el adjunto y la bandeja llevan `sc011:no`: son necesarios para la prueba y deben responder
// sin error, pero SC-011 no los mide. Los 409 por carrera (dos usuarios del mismo área confirman o
// archivan lo mismo a la vez) se declaran esperados y se cuentan aparte (`esperado_409`).
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { BASE, CABECERAS, CREDENCIALES, DURACION } from './comun.js';
import {
  crearTipoGratuito,
  dniAleatorio,
  pdfDe200Kb,
  peticion,
  subidaMultipart,
  uuid,
} from './recepcion-comun.js';

const esperado409 = new Counter('esperado_409');

/** Las operaciones que mide SC-011. */
const MEDIDAS = ['respuesta', 'archivo', 'archivados'];

export const options = {
  scenarios: {
    operadores: { executor: 'constant-vus', exec: 'operador', vus: 10, duration: DURACION },
    areas: { executor: 'constant-vus', exec: 'area', vus: 15, duration: DURACION },
    direccion: { executor: 'constant-vus', exec: 'direccion', vus: 5, duration: DURACION },
  },
  thresholds: {
    'http_req_duration{sc011:si}': ['p(95)<=2000'],
    'http_req_duration{operacion:respuesta}': ['p(95)<=2000'],
    'http_req_duration{operacion:archivo}': ['p(95)<=2000'],
    'http_req_duration{operacion:archivados}': ['p(95)<=2000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
  noCookiesReset: true,
};

function medida(nombre, operacion, { estados = [], headers = {} } = {}) {
  return {
    headers: { ...CABECERAS, ...headers },
    tags: {
      name: nombre,
      subida: 'no',
      operacion,
      sc011: MEDIDAS.includes(operacion) ? 'si' : 'no',
    },
    responseCallback: http.expectedStatuses({ min: 200, max: 299 }, ...estados),
  };
}

function iniciarSesion(cuenta) {
  const res = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    peticion('POST /sesion'),
  );
  if (!check(res, { 'inicio de sesión 200': (r) => r.status === 200 })) {
    fail(`${cuenta.nombreUsuario} no pudo iniciar sesión (${res.status})`);
  }
}

function cuentaDe(lista, nombre) {
  if (!lista || lista.length === 0) {
    fail(`perf/credenciales.json no tiene ${nombre}: vuelva a ejecutar sembrar-perf.`);
  }
  return lista[(exec.vu.idInTest - 1) % lista.length];
}

function registrarIngreso(tipoTramiteId, marca) {
  const subida = http.post(
    `${BASE}/api/v1/recepcion/adjuntos`,
    {
      clase: 'DIGITALIZADO',
      archivo: http.file(pdfDe200Kb(`ing-${marca}`), `ingreso-${marca}.pdf`, 'application/pdf'),
    },
    subidaMultipart('POST /recepcion/adjuntos'),
  );
  if (!check(subida, { 'adjunto subido 201': (r) => r.status === 201 })) return null;
  const registro = http.post(
    `${BASE}/api/v1/recepcion/expedientes`,
    JSON.stringify({
      ingreso: { tipoTramiteId },
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: dniAleatorio(),
        nombres: 'Persona',
        apellidos: `Respuesta ${marca}`,
        aceptaTratamientoDatos: true,
      },
      adjuntos: [subida.json('id')],
    }),
    peticion('POST /recepcion/expedientes', 'no', { 'Idempotency-Key': uuid() }),
  );
  if (!check(registro, { 'ingreso registrado 201': (r) => r.status === 201 })) return null;
  return registro.json('id');
}

function derivar(expedienteId, areaId) {
  const res = http.post(
    `${BASE}/api/v1/derivacion/expedientes/${expedienteId}/derivaciones`,
    JSON.stringify({
      destinos: [
        { areaId, finalidad: 'ATENCION', indicaciones: 'Para su atención (carga de respuestas).' },
      ],
    }),
    medida('POST /derivacion/expedientes/{id}/derivaciones', 'derivacion', {
      headers: { 'Idempotency-Key': uuid() },
    }),
  );
  check(res, { 'derivación registrada 201': (r) => r.status === 201 });
}

function listarBandeja() {
  const res = http.get(
    `${BASE}/api/v1/derivacion/bandeja?vista=PENDIENTES&tamanoPagina=50`,
    medida('GET /derivacion/bandeja', 'bandeja'),
  );
  check(res, { 'bandeja 200': (r) => r.status === 200 });
  return res.status === 200 ? res.json('elementos') || [] : [];
}

function listarArchivados() {
  const res = http.get(
    `${BASE}/api/v1/derivacion/archivados?tamanoPagina=20`,
    medida('GET /derivacion/archivados', 'archivados'),
  );
  check(res, { 'archivados 200': (r) => r.status === 200 });
}

function confirmar(derivacionId) {
  const res = http.post(
    `${BASE}/api/v1/derivacion/derivaciones/${derivacionId}/recepcion`,
    null,
    medida('POST /derivacion/derivaciones/{id}/recepcion', 'recepcion', { estados: [409] }),
  );
  check(res, { 'recepción 200 o 409 por carrera': (r) => r.status === 200 || r.status === 409 });
  if (res.status === 409) esperado409.add(1, { operacion: 'recepcion' });
  return res.status === 200;
}

/** Responde con texto y un PDF; devuelve true si quedó registrada. */
function responder(expedienteId, marca) {
  const adjunto = http.post(
    `${BASE}/api/v1/respuestas/adjuntos`,
    {
      archivo: http.file(pdfDe200Kb(`resp-${marca}`), `respuesta-${marca}.pdf`, 'application/pdf'),
    },
    subidaMultipart('POST /respuestas/adjuntos'),
  );
  if (!check(adjunto, { 'adjunto de respuesta 201': (r) => r.status === 201 })) return false;
  const res = http.post(
    `${BASE}/api/v1/respuestas/expedientes/${expedienteId}/respuestas`,
    JSON.stringify({
      texto: 'Su trámite fue atendido; el documento adjunto es la respuesta (prueba de carga).',
      adjuntos: [adjunto.json('id')],
    }),
    medida('POST /respuestas/expedientes/{id}/respuestas', 'respuesta', {
      headers: { 'Idempotency-Key': uuid() },
    }),
  );
  return check(res, { 'respuesta registrada 201': (r) => r.status === 201 });
}

/** Archiva con motivo; un 409 por carrera es esperado y se cuenta aparte. */
function archivar(expedienteId) {
  const res = http.post(
    `${BASE}/api/v1/derivacion/expedientes/${expedienteId}/archivo`,
    JSON.stringify({ motivo: 'Trámite concluido (prueba de carga).' }),
    medida('POST /derivacion/expedientes/{id}/archivo', 'archivo', {
      estados: [409],
      headers: { 'Idempotency-Key': uuid() },
    }),
  );
  check(res, { 'archivo 201 o 409 por carrera': (r) => r.status === 201 || r.status === 409 });
  if (res.status === 409) esperado409.add(1, { operacion: 'archivo' });
}

export function setup() {
  const tipoTramiteId = crearTipoGratuito('Trámite de carga de respuestas');
  const { areaAtencionId } = CREDENCIALES;
  if (!areaAtencionId) {
    fail('perf/credenciales.json no tiene las áreas de prueba: vuelva a ejecutar sembrar-perf.');
  }
  return { tipoTramiteId, areaAtencionId };
}

let conSesion = false;

export function operador(datos) {
  if (!conSesion) {
    iniciarSesion(cuentaDe(CREDENCIALES.operadores, 'operadores'));
    conSesion = true;
  }
  const marca = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now().toString(36)}`;
  const expedienteId = registrarIngreso(datos.tipoTramiteId, marca);
  if (expedienteId) derivar(expedienteId, datos.areaAtencionId);
  listarArchivados();
  sleep(1);
}

export function area() {
  if (!conSesion) {
    iniciarSesion(cuentaDe(CREDENCIALES.usuariosArea, 'usuarios de área'));
    conSesion = true;
  }
  const marca = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now().toString(36)}`;
  const pendientes = listarBandeja().filter(
    (e) => e.estado === 'PENDIENTE_RECEPCION' && !e.esDevolucion,
  );
  if (pendientes.length > 0) {
    // Repartida por usuario para chocar poco; si dos coinciden, uno recibe 409 (esperado).
    const elegida =
      pendientes[(exec.vu.idInTest * 7 + exec.vu.iterationInScenario) % pendientes.length];
    if (confirmar(elegida.id) && responder(elegida.expedienteId, marca)) {
      // Una de cada tres respondidas se archiva (queda de solo lectura).
      if ((exec.vu.idInTest + exec.vu.iterationInScenario) % 3 === 0)
        archivar(elegida.expedienteId);
    }
  }
  listarArchivados();
  sleep(1);
}

export function direccion() {
  if (!conSesion) {
    iniciarSesion(cuentaDe(CREDENCIALES.direccion, 'usuarios de Dirección'));
    conSesion = true;
  }
  listarBandeja();
  listarArchivados();
  sleep(1);
}
