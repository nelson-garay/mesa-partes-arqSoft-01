// T108 — Registro presencial con 30 operadores simultáneos durante 5 minutos (SC-008): cada
// operador inicia sesión una vez (usuarios de `sembrar-perf`) y repite: subir el documento
// digitalizado (PDF de 200 KB) y registrar el ingreso sin correo.
//   k6 run perf/registro-presencial.k6.js
// La subida lleva la etiqueta `subida:si`; el umbral mide el resto (`subida:no`).
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { BASE, CREDENCIALES, DURACION } from './comun.js';
import {
  cabecerasMultipart,
  crearTipoGratuito,
  dniAleatorio,
  pdfDe200Kb,
  peticion,
  uuid,
} from './recepcion-comun.js';

export const options = {
  scenarios: {
    registro: { executor: 'constant-vus', vus: 30, duration: DURACION },
  },
  thresholds: {
    // SC-008: el 95 % de las respuestas sin subida en 2 s o menos, y ningún error.
    'http_req_duration{subida:no}': ['p(95)<=2000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
  // Cada operador inicia sesión UNA vez: k6 no debe vaciar sus cookies en cada iteración.
  noCookiesReset: true,
};

/** Registra un tipo gratuito propio de esta corrida; su id llega a cada operador virtual. */
export function setup() {
  return { tipoTramiteId: crearTipoGratuito('Trámite de carga presencial') };
}

let conSesion = false;

function iniciarSesion() {
  const cuenta = CREDENCIALES.operadores[(exec.vu.idInTest - 1) % CREDENCIALES.operadores.length];
  const res = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    peticion('POST /sesion'),
  );
  if (!check(res, { 'inicio de sesión 200': (r) => r.status === 200 })) {
    fail(`El operador ${cuenta.nombreUsuario} no pudo iniciar sesión (${res.status})`);
  }
  conSesion = true;
}

export default function (datos) {
  if (!conSesion) iniciarSesion();
  const marca = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now().toString(36)}`;

  // 1. Sube el documento digitalizado (etiqueta subida:si, fuera del umbral).
  const subida = http.post(
    `${BASE}/api/v1/recepcion/adjuntos`,
    {
      clase: 'DIGITALIZADO',
      archivo: http.file(pdfDe200Kb(marca), `escaneo-${marca}.pdf`, 'application/pdf'),
    },
    peticion('POST /recepcion/adjuntos', 'si', cabecerasMultipart()),
  );
  if (!check(subida, { 'adjunto subido 201': (r) => r.status === 201 })) return;

  // 2. Registra el ingreso (sin correo: no hay envío de cargo).
  const registro = http.post(
    `${BASE}/api/v1/recepcion/expedientes`,
    JSON.stringify({
      ingreso: { tipoTramiteId: datos.tipoTramiteId },
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: dniAleatorio(),
        nombres: 'Persona',
        apellidos: `Ventanilla ${marca}`,
        aceptaTratamientoDatos: true,
      },
      adjuntos: [subida.json('id')],
    }),
    peticion('POST /recepcion/expedientes', 'no', { 'Idempotency-Key': uuid() }),
  );
  check(registro, {
    'ingreso registrado 201': (r) => r.status === 201,
    'trae código y clave de consulta': (r) =>
      Boolean(r.json('codigo')) && Boolean(r.json('claveConsulta')),
  });

  sleep(1);
}
