// T103 — Consulta de seguimiento del administrado con 30 consultas a la vez durante 5 minutos
// (SC-011 de la 005). Sin sesión: la consulta es pública, con código y clave.
//
//   k6 run perf/consulta.k6.js
//
// Antes: el sistema levantado con perf/.env.k6 (que eleva el tope de intentos por origen: k6 sale
// de una sola IP) y `sembrar-perf`. Opcional: `perf/precargar-derivacion.sql` y
// `perf/precargar-respuestas.sql` para que la base tenga volumen.
//
// Mezcla por iteración (reparto fijo por VU para que la proporción sea estable):
//   70 % aciertos:             código y clave correctos → 200 (estado, área, recorrido, respuestas);
//   30 % código inexistente:   401 CONSULTA_NO_AUTORIZADA, cada uno con un código distinto para no
//                              agotar el límite por código (5 por ventana).
// No hay «clave incorrecta sobre un expediente real» en la carga: con cientos de fallos sobre unos
// pocos códigos se alcanzaría el máximo y se bloquearían también los aciertos (429). Cuesta lo mismo
// (D4: el código inexistente se verifica contra un hash simulado) y ese caso lo cubren las pruebas
// de seguridad. El 401 es esperado y se cuenta aparte (`esperado_401`); no cuenta como error.
//
// Umbral (SC-011: «el 95 % de las respuestas en 2 s o menos y sin errores»): p(95) ≤ 2000 ms sobre
// todas las consultas, aciertos y fallos (también por separado), 0 % de errores inesperados y todos
// los checks en verdad. Los fallos hacen la misma verificación Argon2id que los aciertos (D4): la
// prueba mide justo ese costo (D13).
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

const esperado401 = new Counter('esperado_401');
/** Expedientes reales que se registran en `setup()` (hay que repartir los intentos fallidos). */
const EXPEDIENTES = Number(__ENV.EXPEDIENTES || 30);

export const options = {
  scenarios: {
    consultas: { executor: 'constant-vus', exec: 'consulta', vus: 30, duration: DURACION },
  },
  thresholds: {
    'http_req_duration{operacion:consulta}': ['p(95)<=2000'],
    'http_req_duration{resultado:acierto}': ['p(95)<=2000'],
    'http_req_duration{resultado:fallo}': ['p(95)<=2000'],
    // El 401 esperado se declara por petición (`responseCallback`), así que no cuenta como fallo.
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
};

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

/** Registra un ingreso presencial gratuito y devuelve su código y su clave de consulta. */
function registrarIngreso(tipoTramiteId, marca) {
  const subida = http.post(
    `${BASE}/api/v1/recepcion/adjuntos`,
    {
      clase: 'DIGITALIZADO',
      archivo: http.file(
        pdfDe200Kb(`consulta-${marca}`),
        `consulta-${marca}.pdf`,
        'application/pdf',
      ),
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
        apellidos: `Consulta ${marca}`,
        aceptaTratamientoDatos: true,
      },
      adjuntos: [subida.json('id')],
    }),
    peticion('POST /recepcion/expedientes', 'no', { 'Idempotency-Key': uuid() }),
  );
  if (!check(registro, { 'ingreso registrado 201': (r) => r.status === 201 })) return null;
  return { codigo: registro.json('codigo'), clave: registro.json('claveConsulta') };
}

/** Deja listos los expedientes que se consultarán; la clave solo se entrega al registrarlos. */
export function setup() {
  const tipoTramiteId = crearTipoGratuito('Trámite de carga de consulta');
  iniciarSesion(CREDENCIALES.operadores[0]);
  const marca = Date.now().toString(36);
  const expedientes = [];
  for (let i = 0; i < EXPEDIENTES; i++) {
    const e = registrarIngreso(tipoTramiteId, `${marca}-${i}`);
    if (!e || !e.codigo || !e.clave) fail('No se pudo registrar un expediente para la consulta.');
    expedientes.push(e);
  }
  return { expedientes };
}

/** Opciones de una consulta: `resultado` y si el 401 es esperado. */
function consultaConOpciones(resultado, esperaFallo) {
  return {
    headers: { ...CABECERAS },
    tags: { name: 'POST /publico/seguimiento', operacion: 'consulta', resultado },
    responseCallback: esperaFallo
      ? http.expectedStatuses({ min: 200, max: 299 }, 401)
      : http.expectedStatuses({ min: 200, max: 299 }),
  };
}

export function consulta(datos) {
  const turno = (exec.vu.idInTest + exec.vu.iterationInScenario) % 10;
  const real =
    datos.expedientes[
      (exec.vu.idInTest * 7 + exec.vu.iterationInScenario) % datos.expedientes.length
    ];

  if (turno < 7) {
    const res = http.post(
      `${BASE}/api/v1/publico/seguimiento`,
      JSON.stringify({ codigo: real.codigo, clave: real.clave }),
      consultaConOpciones('acierto', false),
    );
    check(res, {
      'acierto 200': (r) => r.status === 200,
      'no-store en la respuesta': (r) => (r.headers['Cache-Control'] || '').includes('no-store'),
    });
  } else {
    // Código inexistente: un código distinto cada vez, con la forma de uno real.
    const inexistente = `EXP-2999-${String(Math.floor(Math.random() * 999999)).padStart(6, '0')}`;
    const res = http.post(
      `${BASE}/api/v1/publico/seguimiento`,
      JSON.stringify({ codigo: inexistente, clave: 'ZZZZ-9999-ZZZZ' }),
      consultaConOpciones('fallo', true),
    );
    check(res, {
      'código inexistente 401 CONSULTA_NO_AUTORIZADA': (r) =>
        r.status === 401 && r.json('codigo') === 'CONSULTA_NO_AUTORIZADA',
    });
    if (res.status === 401) esperado401.add(1, { tipo: 'codigo_inexistente' });
  }
  sleep(1);
}
