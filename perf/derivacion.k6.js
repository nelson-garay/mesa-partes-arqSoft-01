// T156 y T186 — Derivación con 30 usuarios a la vez durante 5 minutos (SC-008 de la 003):
//   10 operadores de Mesa de Partes: listan su bandeja, registran un ingreso, lo derivan y confirman
//                                    la recepción de una devolución;
//   15 usuarios de área:             listan su bandeja, confirman la recepción de una derivación,
//                                    la devuelven y descargan un voucher de ATENCION (200);
//    5 usuarios de Dirección:        listan su bandeja y piden el voucher de un expediente que solo
//                                    tienen para CONOCIMIENTO (403 VOUCHER_SOLO_ATENCION, QS-25).
//
//   k6 run perf/derivacion.k6.js
//
// Antes: el sistema levantado con perf/.env.k6, `sembrar-perf` (crea los usuarios de área y de
// Dirección y sus dos áreas) y la precarga `perf/precargar-derivacion.sql`.
//
// Umbral (SC-008: "con 30 usuarios a la vez, el 95 % de las respuestas de bandeja, derivación,
// recepción y devolución llega en 2 segundos o menos y sin errores"): p(95) ≤ 2000 ms sobre las
// peticiones etiquetadas `sc008:si` (esas cuatro operaciones, también una por una) y 0 % de
// errores. Registrar el ingreso, subir su PDF, el detalle y las descargas del voucher llevan
// `sc008:no`: son necesarios para la prueba pero SC-008 no los mide; sí deben responder sin error.
//
// Respuestas esperadas, fuera del 0 % de errores y contadas aparte:
//   409 — dos usuarios de área confirman a la vez la misma derivación (gana uno): contador
//         `esperado_409`, por operación;
//   403 — la descarga del voucher desde un área de conocimiento: etiqueta `esperado:403` y
//         contador `esperado_403_voucher`. Se comprueba además que el código sea
//         VOUCHER_SOLO_ATENCION (no SIN_DERIVACION_VIGENTE).
// Cada operador y cada usuario de área inicia sesión una vez (noCookiesReset).
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { BASE, CABECERAS, CREDENCIALES, DURACION } from './comun.js';
import {
  crearTipoConCosto,
  crearTipoGratuito,
  dniAleatorio,
  pdfDe200Kb,
  peticion,
  subidaMultipart,
  uuid,
} from './recepcion-comun.js';

const esperado409 = new Counter('esperado_409');
const esperado403Voucher = new Counter('esperado_403_voucher');

/** Las cuatro operaciones que mide SC-008. */
const MEDIDAS = ['bandeja', 'derivacion', 'recepcion', 'devolucion'];

export const options = {
  scenarios: {
    operadores: { executor: 'constant-vus', exec: 'operador', vus: 10, duration: DURACION },
    areas: { executor: 'constant-vus', exec: 'area', vus: 15, duration: DURACION },
    direccion: { executor: 'constant-vus', exec: 'direccion', vus: 5, duration: DURACION },
  },
  thresholds: {
    'http_req_duration{sc008:si}': ['p(95)<=2000'],
    'http_req_duration{operacion:bandeja}': ['p(95)<=2000'],
    'http_req_duration{operacion:derivacion}': ['p(95)<=2000'],
    'http_req_duration{operacion:recepcion}': ['p(95)<=2000'],
    'http_req_duration{operacion:devolucion}': ['p(95)<=2000'],
    // Los 409 y el 403 esperados se declaran por petición (`estados`), así que no cuentan aquí.
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
  noCookiesReset: true,
};

/**
 * Opciones de una petición: nombre, operación y si la mide SC-008. `estados` agrega los códigos
 * esperados además de los 2xx (409 por carreras, 403 del voucher).
 */
function medida(nombre, operacion, { estados = [], headers = {}, tags = {} } = {}) {
  return {
    headers: { ...CABECERAS, ...headers },
    tags: {
      name: nombre,
      subida: 'no',
      operacion,
      sc008: MEDIDAS.includes(operacion) ? 'si' : 'no',
      ...tags,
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

/**
 * La cuenta que le toca al VU en la lista; si faltan, avisa que hay que volver a sembrar.
 * `exec.vu.idInTest` es único en toda la prueba, pero k6 no da un número propio dentro del
 * escenario: dos VU de un mismo escenario podrían compartir cuenta si sus ids difieren en un
 * múltiplo del tamaño de la lista. Es inocuo: cada VU tiene su propio cookie jar, y el 409 por
 * carrera ya está contemplado.
 */
function cuentaDe(lista, nombre) {
  if (!lista || lista.length === 0) {
    fail(`perf/credenciales.json no tiene ${nombre}: vuelva a ejecutar sembrar-perf (T154).`);
  }
  return lista[(exec.vu.idInTest - 1) % lista.length];
}

/** Registra un ingreso presencial del tipo dado (con su PDF y, si se pide, un voucher). */
function registrarIngreso(tipoTramiteId, marca, conVoucher) {
  const clases = conVoucher ? ['DIGITALIZADO', 'VOUCHER'] : ['DIGITALIZADO'];
  const adjuntos = [];
  for (const clase of clases) {
    const subida = http.post(
      `${BASE}/api/v1/recepcion/adjuntos`,
      {
        clase,
        archivo: http.file(
          pdfDe200Kb(`${marca}-${clase}`),
          `${clase.toLowerCase()}-${marca}.pdf`,
          'application/pdf',
        ),
      },
      subidaMultipart('POST /recepcion/adjuntos'),
    );
    if (!check(subida, { 'adjunto subido 201': (r) => r.status === 201 })) return null;
    adjuntos.push(subida.json('id'));
  }
  const registro = http.post(
    `${BASE}/api/v1/recepcion/expedientes`,
    JSON.stringify({
      ingreso: { tipoTramiteId },
      administrado: {
        tipoDocumento: 'DNI',
        numeroDocumento: dniAleatorio(),
        nombres: 'Persona',
        apellidos: `Derivación ${marca}`,
        aceptaTratamientoDatos: true,
      },
      adjuntos,
    }),
    peticion('POST /recepcion/expedientes', 'no', { 'Idempotency-Key': uuid() }),
  );
  if (!check(registro, { 'ingreso registrado 201': (r) => r.status === 201 })) return null;
  const voucher = (registro.json('documentos') || []).find((d) => d.clase === 'VOUCHER');
  return { expedienteId: registro.json('id'), voucherId: voucher ? voucher.id : null };
}

function derivar(expedienteId, areaId, finalidad, indicaciones) {
  const res = http.post(
    `${BASE}/api/v1/derivacion/expedientes/${expedienteId}/derivaciones`,
    JSON.stringify({ destinos: [{ areaId, finalidad, indicaciones }] }),
    medida('POST /derivacion/expedientes/{id}/derivaciones', 'derivacion', {
      headers: { 'Idempotency-Key': uuid() },
    }),
  );
  check(res, { 'derivación registrada 201': (r) => r.status === 201 });
  return res;
}

function listarBandeja(consulta = 'vista=PENDIENTES&tamanoPagina=50') {
  const res = http.get(
    `${BASE}/api/v1/derivacion/bandeja?${consulta}`,
    medida('GET /derivacion/bandeja', 'bandeja'),
  );
  check(res, { 'bandeja 200': (r) => r.status === 200 });
  return res.status === 200 ? res.json('elementos') || [] : [];
}

/** Confirma la recepción; un 409 por carrera es esperado y se cuenta aparte. */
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

function devolver(derivacionId) {
  const res = http.post(
    `${BASE}/api/v1/derivacion/derivaciones/${derivacionId}/devolucion`,
    JSON.stringify({ motivo: 'No corresponde a esta área (prueba de carga).' }),
    medida('POST /derivacion/derivaciones/{id}/devolucion', 'devolucion', {
      headers: { 'Idempotency-Key': uuid() },
    }),
  );
  check(res, { 'devolución 201': (r) => r.status === 201 });
}

const rutaVoucher = (f) =>
  `${BASE}/api/v1/derivacion/expedientes/${f.expedienteId}/documentos/${f.voucherId}`;

/**
 * Deja listos dos expedientes con voucher, uno derivado a un área de ATENCION y otro a Dirección
 * solo para CONOCIMIENTO (QS-25). Quedan vigentes toda la prueba: nadie los devuelve.
 */
export function setup() {
  const tipoTramiteId = crearTipoGratuito('Trámite de carga de derivación');
  const tipoConCostoId = crearTipoConCosto('Trámite con voucher de carga de derivación');
  const { areaAtencionId, areaDireccionId } = CREDENCIALES;
  if (!areaAtencionId || !areaDireccionId) {
    fail(
      'perf/credenciales.json no tiene las áreas de prueba: vuelva a ejecutar sembrar-perf (T154).',
    );
  }

  iniciarSesion(CREDENCIALES.operadores[0]);
  const marca = Date.now().toString(36);
  const preparar = (areaId, finalidad) => {
    const ingreso = registrarIngreso(tipoConCostoId, `${marca}-${finalidad}`, true);
    if (!ingreso || !ingreso.voucherId) fail('No se pudo registrar el ingreso con voucher.');
    const res = derivar(
      ingreso.expedienteId,
      areaId,
      finalidad,
      'Expediente de la prueba de carga.',
    );
    if (res.status !== 201) fail(`No se pudo derivar el ingreso con voucher (${res.status}).`);
    return ingreso;
  };
  return {
    tipoTramiteId,
    areaAtencionId,
    areaDireccionId,
    atencion: preparar(areaAtencionId, 'ATENCION'),
    conocimiento: preparar(areaDireccionId, 'CONOCIMIENTO'),
  };
}

let conSesion = false;

export function operador(datos) {
  if (!conSesion) {
    iniciarSesion(cuentaDe(CREDENCIALES.operadores, 'operadores'));
    conSesion = true;
  }
  const marca = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now().toString(36)}`;

  // 1. Su bandeja y, si hay una devolución pendiente, confirma su recepción.
  const bandeja = listarBandeja();
  const devoluciones = bandeja.filter((e) => e.esDevolucion && e.estado === 'PENDIENTE_RECEPCION');
  if (devoluciones.length > 0) {
    confirmar(
      devoluciones[(exec.vu.idInTest + exec.vu.iterationInScenario) % devoluciones.length].id,
    );
  }

  // 2. Registra un ingreso (necesario para tener algo que derivar; no lo mide SC-008).
  const ingreso = registrarIngreso(datos.tipoTramiteId, marca, false);
  if (!ingreso) return;

  // 3. Lo deriva al área de atención (la preparación y el registro son la derivación).
  const preparacion = http.get(
    `${BASE}/api/v1/derivacion/expedientes/${ingreso.expedienteId}/preparacion`,
    medida('GET /derivacion/expedientes/{id}/preparacion', 'derivacion'),
  );
  check(preparacion, { 'preparación 200': (r) => r.status === 200 });
  derivar(ingreso.expedienteId, datos.areaAtencionId, 'ATENCION', 'Para su atención (carga).');
  sleep(1);
}

export function area(datos) {
  if (!conSesion) {
    iniciarSesion(cuentaDe(CREDENCIALES.usuariosArea, 'usuarios de área'));
    conSesion = true;
  }

  // 1. Su bandeja; elige una derivación pendiente (repartida por usuario para chocar poco; la del
  //    voucher de la prueba nunca se toca).
  const pendientes = listarBandeja().filter(
    (e) =>
      e.estado === 'PENDIENTE_RECEPCION' &&
      !e.esDevolucion &&
      e.expedienteId !== datos.atencion.expedienteId,
  );
  if (pendientes.length > 0) {
    const elegida =
      pendientes[(exec.vu.idInTest * 7 + exec.vu.iterationInScenario) % pendientes.length];
    // 2. Confirma la recepción y, si le tocó, abre el expediente y la devuelve.
    if (confirmar(elegida.id)) {
      const detalle = http.get(
        `${BASE}/api/v1/derivacion/expedientes/${elegida.expedienteId}`,
        medida('GET /derivacion/expedientes/{id}', 'detalle'),
      );
      check(detalle, { 'detalle del expediente 200': (r) => r.status === 200 });
      devolver(elegida.id);
    }
  }

  // 3. Voucher de un expediente derivado para ATENCION: se descarga (QS-25).
  const voucher = http.get(
    rutaVoucher(datos.atencion),
    medida('GET /derivacion/expedientes/{id}/documentos/{id} (voucher, atención)', 'voucher'),
  );
  check(voucher, { 'voucher de atención 200': (r) => r.status === 200 });
  sleep(1);
}

export function direccion(datos) {
  if (!conSesion) {
    iniciarSesion(cuentaDe(CREDENCIALES.direccion, 'usuarios de Dirección'));
    conSesion = true;
  }
  listarBandeja();

  // Un expediente derivado solo para CONOCIMIENTO: el detalle no trae el voucher y su descarga
  // responde 403 VOUCHER_SOLO_ATENCION (QS-25), no SIN_DERIVACION_VIGENTE.
  const detalle = http.get(
    `${BASE}/api/v1/derivacion/expedientes/${datos.conocimiento.expedienteId}`,
    medida('GET /derivacion/expedientes/{id}', 'detalle'),
  );
  check(detalle, {
    'detalle de conocimiento 200': (r) => r.status === 200,
    'el detalle no incluye el voucher': (r) =>
      r.status === 200 && !(r.json('documentos') || []).some((d) => d.clase === 'VOUCHER'),
  });
  const voucher = http.get(
    rutaVoucher(datos.conocimiento),
    medida('GET /derivacion/expedientes/{id}/documentos/{id} (voucher, conocimiento)', 'voucher', {
      estados: [403],
      tags: { esperado: '403' },
    }),
  );
  check(voucher, {
    'voucher de conocimiento 403 VOUCHER_SOLO_ATENCION': (r) =>
      r.status === 403 && r.json('codigo') === 'VOUCHER_SOLO_ATENCION',
  });
  if (voucher.status === 403) esperado403Voucher.add(1);
  sleep(1);
}
