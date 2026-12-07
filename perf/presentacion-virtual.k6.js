// T107 — Presentación virtual con 30 administrados simultáneos durante 5 minutos (SC-008):
// cada iteración recorre el portal público sin cuenta: catálogo, código de verificación (leído de
// Mailpit), confirmación, subida de un PDF de 200 KB y envío.
//   k6 run perf/presentacion-virtual.k6.js
// Requiere el sistema con docker-compose.pruebas.yml (Mailpit) y perf/.env.k6 (límites públicos
// elevados, porque k6 sale de una sola IP). La subida lleva la etiqueta `subida:si` y el umbral
// mide el resto (`subida:no`); las lecturas de Mailpit llevan `subida:n/a` y quedan fuera.
import exec from 'k6/execution';
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE, DURACION } from './comun.js';
import {
  cabecerasMultipart,
  crearTipoGratuito,
  dniAleatorio,
  leerCodigo,
  pdfDe200Kb,
  peticion,
  uuid,
} from './recepcion-comun.js';

export const options = {
  scenarios: {
    presentacion: { executor: 'constant-vus', vus: 30, duration: DURACION },
  },
  thresholds: {
    // SC-008: el 95 % de las respuestas sin subida en 2 s o menos, y ningún error.
    'http_req_duration{subida:no}': ['p(95)<=2000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
};

/** Registra un tipo gratuito propio de esta corrida; su id llega a cada usuario virtual. */
export function setup() {
  return { tipoTramiteId: crearTipoGratuito('Trámite de carga virtual') };
}

export default function (datos) {
  const marca = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now().toString(36)}`;
  const correo = `k6.${marca}@carga.pruebas.pe`;

  // 1. El administrado mira el catálogo.
  const catalogo = http.get(
    `${BASE}/api/v1/publico/tipos-tramite`,
    peticion('GET /publico/tipos-tramite'),
  );
  check(catalogo, { 'catálogo 200': (r) => r.status === 200 });

  // 2. Pide el código y lo lee de su correo (Mailpit).
  const pedido = http.post(
    `${BASE}/api/v1/publico/verificaciones-correo`,
    JSON.stringify({ correo }),
    peticion('POST /publico/verificaciones-correo'),
  );
  if (!check(pedido, { 'código pedido 2xx': (r) => r.status >= 200 && r.status < 300 })) return;
  const codigo = leerCodigo(correo);
  if (!check(codigo, { 'el código llegó al correo': (c) => c !== null })) return;

  // 3. Confirma el código y recibe el token de envío.
  const confirmacion = http.post(
    `${BASE}/api/v1/publico/verificaciones-correo/${pedido.json('id')}/confirmacion`,
    JSON.stringify({ codigoVerificacion: codigo }),
    peticion('POST /publico/verificaciones-correo/{id}/confirmacion'),
  );
  if (!check(confirmacion, { 'código confirmado 200': (r) => r.status === 200 })) return;
  const tokenEnvio = confirmacion.json('tokenEnvio');

  // 4. Sube un PDF de 200 KB (etiqueta subida:si, fuera del umbral).
  const subida = http.post(
    `${BASE}/api/v1/publico/adjuntos`,
    {
      clase: 'SOLICITUD',
      archivo: http.file(pdfDe200Kb(marca), `solicitud-${marca}.pdf`, 'application/pdf'),
    },
    peticion('POST /publico/adjuntos', 'si', {
      ...cabecerasMultipart(),
      'X-Token-Envio': tokenEnvio,
    }),
  );
  if (!check(subida, { 'adjunto subido 201': (r) => r.status === 201 })) return;

  // 5. Presenta el trámite.
  const presentado = http.post(
    `${BASE}/api/v1/publico/expedientes`,
    JSON.stringify({
      ingreso: { tipoTramiteId: datos.tipoTramiteId },
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: dniAleatorio(),
        nombres: 'Persona',
        apellidos: `Carga ${marca}`,
        correo,
      },
      adjuntos: [subida.json('id')],
    }),
    peticion('POST /publico/expedientes', 'no', {
      'X-Token-Envio': tokenEnvio,
      'Idempotency-Key': uuid(),
    }),
  );
  check(presentado, {
    'trámite presentado 201': (r) => r.status === 201,
    'trae el código del expediente': (r) => Boolean(r.json('codigo')),
  });

  sleep(1);
}
