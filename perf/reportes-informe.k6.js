// T066 — Informe PDF del reporte mientras corre el escenario de `perf/reportes.k6.js` (007, ADR-022,
// SC-006): UN Operador pide el informe más o menos cada 20 segundos durante 2 minutos (~6 PDF). Cada
// informe deja su evento REPORTE_EXPEDIENTES_GENERADO ANTES de generar el PDF, así que esta prueba mide
// también el costo de auditar. Archivo propio: `perf/reportes.k6.js` no se edita; se corren JUNTOS:
//
//   k6 run perf/reportes.k6.js            (en una terminal)
//   k6 run perf/reportes-informe.k6.js    (en otra, a la vez)
//
// Antes: lo mismo que `perf/reportes.k6.js` (sistema con perf/.env.k6, `sembrar-perf` y las tres
// precargas). Igual que la 007 completa, esta base no evalúa la cadena de huellas.
//
// Umbrales (los mismos del reporte): p(95) ≤ 2000 ms, máximo < 5000 ms y 0 fallos. Un 200 que no sea un
// PDF (`%PDF`) cuenta como fallo.
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { BASE, CABECERAS, CREDENCIALES } from './comun.js';

const DURACION_INFORME = __ENV.DURACION || '2m';

export const options = {
  scenarios: {
    informe: { executor: 'constant-vus', exec: 'informe', vus: 1, duration: DURACION_INFORME },
  },
  thresholds: {
    'http_req_duration{operacion:informe}': ['p(95)<=2000', 'max<5000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
  noCookiesReset: true,
};

const dos = (n) => String(n).padStart(2, '0');

function mesReciente() {
  const hoy = new Date();
  const total = hoy.getFullYear() * 12 + hoy.getMonth() - (1 + Math.floor(Math.random() * 24));
  return `${Math.floor(total / 12)}-${dos((total % 12) + 1)}`;
}

let conSesion = false;
function iniciarSesion() {
  const lista = CREDENCIALES.operadores;
  if (!lista || lista.length === 0) {
    fail('perf/credenciales.json no tiene operadores: vuelva a ejecutar sembrar-perf.');
  }
  const cuenta = lista[(exec.vu.idInTest - 1) % lista.length];
  const res = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    { headers: CABECERAS, tags: { name: 'POST /sesion', operacion: 'sesion' } },
  );
  if (!check(res, { 'inicio de sesión 200': (r) => r.status === 200 })) {
    fail(`${cuenta.nombreUsuario} no pudo iniciar sesión (${res.status})`);
  }
}

export function informe() {
  if (!conSesion) {
    iniciarSesion();
    conSesion = true;
  }
  const res = http.get(
    `${BASE}/api/v1/reportes/expedientes/informe?periodo=MES&valor=${mesReciente()}`,
    {
      headers: CABECERAS,
      tags: { name: 'GET /reportes/expedientes/informe', operacion: 'informe' },
      responseType: 'binary',
    },
  );
  check(res, {
    'informe 200': (r) => r.status === 200,
    'es un PDF': (r) =>
      r.status === 200 && String.fromCharCode(...new Uint8Array(r.body, 0, 4)) === '%PDF',
    'attachment y no-store': (r) =>
      r.status === 200 &&
      r.headers['Cache-Control'] === 'no-store' &&
      /attachment; filename="reporte-expedientes\.pdf"/.test(
        r.headers['Content-Disposition'] || '',
      ),
  });
  // ~20 s entre informes (la duración de la petición cuenta en la espera).
  sleep(20);
}
