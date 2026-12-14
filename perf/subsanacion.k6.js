// T092 — Subsanación pública con carga baja (004, SC-012 y D7): cada usuario virtual subsana UNA vez un
// expediente observado, con un PDF de unos 200 KB, en una sola petición `multipart/form-data`
// (codigo, clave, declaraciones, archivos; ADR-025). Es el camino más costoso de la 004: autentica con
// Argon2id, valida el archivo, lo escribe y registra la subsanación y sus eventos en una transacción.
//
//   k6 run perf/subsanacion.k6.js
//   k6 run -e SUBSANACIONES=40 perf/subsanacion.k6.js     (más usuarios virtuales)
//
// Antes: el sistema levantado con perf/.env.k6 (que eleva el tope de intentos por origen: k6 sale de una
// sola IP) y `sembrar-perf`. Opcional: `perf/precargar-derivacion.sql` y
// `perf/precargar-observaciones.sql` para que la base tenga volumen.
//
// `setup()` deja listos los expedientes: un operador registra N ingresos y los deriva al área de
// atención; un usuario de esa área confirma la recepción y los observa. Después cada usuario virtual
// subsana el suyo, una sola vez. La clave de consulta solo se entrega al registrar el ingreso.
//
// Umbral [SUPUESTO] (la 005 fijó 2 s para la consulta; no hay una meta propia para subsanar, SC-012 pide
// «sin degradación medible»): p(95) ≤ 2000 ms sobre las subsanaciones y 0 % de errores. Medida baja a
// propósito: es una comprobación de que subsanar funciona bajo carga ligera, no una prueba de capacidad.
// `perf/consulta.k6.js` se corre aparte, sin editar, y se compara con su línea base (SC-012, D7).
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail } from 'k6';
import { BASE, CABECERAS, CREDENCIALES, DURACION } from './comun.js';
import {
  crearTipoGratuito,
  dniAleatorio,
  pdfDe200Kb,
  peticion,
  subidaMultipart,
  uuid,
} from './recepcion-comun.js';

const SUBSANACIONES = Number(__ENV.SUBSANACIONES || 20);

export const options = {
  scenarios: {
    subsanaciones: {
      executor: 'per-vu-iterations',
      exec: 'subsanar',
      vus: SUBSANACIONES,
      iterations: 1,
      maxDuration: DURACION,
    },
  },
  thresholds: {
    'http_req_duration{operacion:subsanacion}': ['p(95)<=2000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
};

/**
 * Cuerpo `multipart/form-data` con las partes en el orden del arreglo (sin depender del orden de
 * las claves de un objeto). Todo el contenido es ASCII (el PDF de prueba lo es), así que la cadena
 * viaja byte a byte.
 */
function cuerpoMultipart(frontera, partes) {
  let cuerpo = '';
  for (const p of partes) {
    cuerpo += `--${frontera}\r\n`;
    cuerpo += p.archivo
      ? `Content-Disposition: form-data; name="${p.nombre}"; filename="${p.archivo}"\r\n` +
        `Content-Type: ${p.tipo}\r\n\r\n`
      : `Content-Disposition: form-data; name="${p.nombre}"\r\n\r\n`;
    cuerpo += `${p.valor}\r\n`;
  }
  return `${cuerpo}--${frontera}--\r\n`;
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

function conOtraSesion(cuenta) {
  http.cookieJar().clear(BASE);
  iniciarSesion(cuenta);
}

/** Registra un ingreso presencial gratuito y lo deriva; devuelve lo necesario para observarlo. */
function registrarYDerivar(tipoTramiteId, areaAtencionId, marca) {
  const subida = http.post(
    `${BASE}/api/v1/recepcion/adjuntos`,
    {
      clase: 'DIGITALIZADO',
      archivo: http.file(pdfDe200Kb(`sub-ing-${marca}`), `ingreso-${marca}.pdf`, 'application/pdf'),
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
        apellidos: `Subsanacion ${marca}`,
        aceptaTratamientoDatos: true,
      },
      adjuntos: [subida.json('id')],
    }),
    peticion('POST /recepcion/expedientes', 'no', { 'Idempotency-Key': uuid() }),
  );
  if (!check(registro, { 'ingreso registrado 201': (r) => r.status === 201 })) return null;
  const expedienteId = registro.json('id');
  const derivada = http.post(
    `${BASE}/api/v1/derivacion/expedientes/${expedienteId}/derivaciones`,
    JSON.stringify({
      destinos: [
        {
          areaId: areaAtencionId,
          finalidad: 'ATENCION',
          indicaciones: 'Para su atención (carga de subsanación).',
        },
      ],
    }),
    peticion('POST /derivacion/expedientes/{id}/derivaciones', 'no', { 'Idempotency-Key': uuid() }),
  );
  if (!check(derivada, { 'derivación registrada 201': (r) => r.status === 201 })) return null;
  return {
    expedienteId,
    derivacionId: derivada.json('derivaciones.0.id'),
    codigo: registro.json('codigo'),
    clave: registro.json('claveConsulta'),
  };
}

export function setup() {
  const tipoTramiteId = crearTipoGratuito('Trámite de carga de subsanación');
  const { areaAtencionId } = CREDENCIALES;
  if (!areaAtencionId) {
    fail('perf/credenciales.json no tiene las áreas de prueba: vuelva a ejecutar sembrar-perf.');
  }
  const marca = Date.now().toString(36);

  // 1) Mesa de Partes registra y deriva todos los ingresos.
  iniciarSesion(CREDENCIALES.operadores[0]);
  const expedientes = [];
  for (let i = 0; i < SUBSANACIONES; i++) {
    const e = registrarYDerivar(tipoTramiteId, areaAtencionId, `${marca}-${i}`);
    if (!e || !e.codigo || !e.clave || !e.derivacionId) {
      fail('No se pudo dejar listo un expediente para subsanar.');
    }
    expedientes.push(e);
  }

  // 2) El área de atención confirma la recepción y observa cada uno.
  conOtraSesion(CREDENCIALES.usuariosArea[0]);
  for (const e of expedientes) {
    const recibida = http.post(
      `${BASE}/api/v1/derivacion/derivaciones/${e.derivacionId}/recepcion`,
      null,
      peticion('POST /derivacion/derivaciones/{id}/recepcion'),
    );
    if (!check(recibida, { 'recepción 200': (r) => r.status === 200 })) fail('No se pudo recibir.');
    const observada = http.post(
      `${BASE}/api/v1/observaciones/expedientes/${e.expedienteId}/observaciones`,
      JSON.stringify({ motivo: 'Falta un documento (prueba de carga de subsanación).' }),
      peticion('POST /observaciones/expedientes/{id}/observaciones', 'no', {
        'Idempotency-Key': uuid(),
      }),
    );
    if (!check(observada, { 'observación 201': (r) => r.status === 201 })) {
      fail('No se pudo observar un expediente.');
    }
  }
  http.cookieJar().clear(BASE);
  return { expedientes };
}

export function subsanar(datos) {
  const e = datos.expedientes[exec.vu.idInTest - 1];
  if (!e) fail('No hay un expediente observado para este usuario virtual.');
  const { 'Content-Type': _json, ...cabeceras } = CABECERAS;
  // El orden de los campos importa (ADR-025): codigo, clave, declaraciones y por último archivos.
  // k6 no lo garantiza con un objeto, así que el cuerpo multipart se arma a mano, en ese orden.
  const frontera = `----k6subsanacion${exec.vu.idInTest}x${uuid().replace(/-/g, '')}`;
  const cuerpo = cuerpoMultipart(frontera, [
    { nombre: 'codigo', valor: e.codigo },
    { nombre: 'clave', valor: e.clave },
    { nombre: 'declaraciones', valor: JSON.stringify([{ accion: 'AGREGA' }]) },
    {
      nombre: 'archivos',
      valor: pdfDe200Kb(`sub-${e.codigo}`),
      archivo: `subsanacion-${e.codigo}.pdf`,
      tipo: 'application/pdf',
    },
  ]);
  const res = http.post(
    `${BASE}/api/v1/publico/seguimiento/subsanacion`,
    cuerpo,
    {
      headers: {
        ...cabeceras,
        'Content-Type': `multipart/form-data; boundary=${frontera}`,
        'Idempotency-Key': uuid(),
      },
      tags: {
        name: 'POST /publico/seguimiento/subsanacion',
        operacion: 'subsanacion',
        subida: 'si',
      },
      responseCallback: http.expectedStatuses({ min: 200, max: 299 }),
    },
  );
  check(res, {
    'subsanación 201': (r) => r.status === 201,
    'no-store en la respuesta': (r) => (r.headers['Cache-Control'] || '').includes('no-store'),
  });
}
