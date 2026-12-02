// T128 — Inicio y cierre de sesión con 30 usuarios simultáneos durante 5 minutos (SC-007, AC06).
// Cada usuario virtual usa su propia cuenta de prueba (perf/credenciales.json) para no activar el
// bloqueo por intentos; el límite por IP se eleva con perf/.env.k6 (k6 sale de una sola IP).
//   k6 run perf/inicio-sesion.k6.js
import exec from 'k6/execution';
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE, CREDENCIALES, DURACION, opciones } from './comun.js';

export const options = {
  scenarios: {
    inicio_sesion: { executor: 'constant-vus', vus: 30, duration: DURACION },
  },
  thresholds: {
    // SC-007: el 95 % de las respuestas en menos de 2 s, y ningún error.
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  // Caddy usa su CA local para "localhost".
  insecureSkipTLSVerify: true,
};

export default function () {
  const cuentas = CREDENCIALES.operadores;
  const cuenta = cuentas[(exec.vu.idInTest - 1) % cuentas.length];

  const inicio = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    opciones('POST /sesion'),
  );
  check(inicio, { 'inicio de sesión 200': (r) => r.status === 200 });

  const sesion = http.get(`${BASE}/api/v1/sesion`, opciones('GET /sesion'));
  check(sesion, { 'sesión vigente 200': (r) => r.status === 200 });

  const cierre = http.del(`${BASE}/api/v1/sesion`, null, opciones('DELETE /sesion'));
  check(cierre, { 'cierre de sesión 204': (r) => r.status === 204 });

  // Tiempo de "lectura" de una persona entre una acción y otra.
  sleep(1);
}
