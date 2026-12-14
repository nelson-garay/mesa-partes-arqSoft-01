// T138 — Administración con 5 administradores simultáneos durante 5 minutos (SC-007): cada uno
// inicia sesión una vez y repite crear usuario, editar usuario (If-Match), crear área y editar
// área, con nombres únicos por usuario virtual e iteración.
//   k6 run perf/administracion.k6.js
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { BASE, CREDENCIALES, DURACION, opciones } from './comun.js';

export const options = {
  scenarios: {
    administracion: { executor: 'constant-vus', vus: 5, duration: DURACION },
  },
  thresholds: {
    // SC-007: el 95 % de las respuestas en 2 s o menos, y ningún error.
    http_req_duration: ['p(95)<=2000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
  // Cada administrador inicia sesión UNA vez: k6 no debe vaciar sus cookies en cada iteración
  // (por defecto lo hace, y la cookie de sesión se perdería).
  noCookiesReset: true,
};

let conSesion = false;

function iniciarSesion() {
  const cuenta =
    CREDENCIALES.administradores[(exec.vu.idInTest - 1) % CREDENCIALES.administradores.length];
  const res = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    opciones('POST /sesion'),
  );
  if (!check(res, { 'inicio de sesión 200': (r) => r.status === 200 })) {
    fail(`El administrador ${cuenta.nombreUsuario} no pudo iniciar sesión (${res.status})`);
  }
  conSesion = true;
}

export default function () {
  if (!conSesion) iniciarSesion();
  const marca = `${exec.vu.idInTest}-${exec.vu.iterationInScenario}-${Date.now().toString(36)}`;

  // Crear usuario y editarlo con la versión recibida (bloqueo optimista, research D6).
  const usuario = http.post(
    `${BASE}/api/v1/usuarios`,
    JSON.stringify({
      nombreUsuario: `k6.${marca}`.slice(0, 50),
      nombreCompleto: `Usuario de carga ${marca}`,
      rol: 'OPERADOR_MESA_PARTES',
      areaId: CREDENCIALES.areaId,
      contrasenaInicial: `frase de carga para la prueba numero ${marca}`,
    }),
    opciones('POST /usuarios'),
  );
  if (check(usuario, { 'usuario creado 201': (r) => r.status === 201 })) {
    const editado = http.patch(
      `${BASE}/api/v1/usuarios/${usuario.json('id')}`,
      JSON.stringify({ nombreCompleto: `Usuario de carga editado ${marca}` }),
      opciones('PATCH /usuarios/{id}', { headers: { 'If-Match': usuario.headers.Etag } }),
    );
    check(editado, { 'usuario editado 200': (r) => r.status === 200 });
  }

  // Crear área y renombrarla.
  const area = http.post(
    `${BASE}/api/v1/areas`,
    JSON.stringify({ nombre: `Área de carga ${marca}` }),
    opciones('POST /areas'),
  );
  if (check(area, { 'área creada 201': (r) => r.status === 201 })) {
    const renombrada = http.patch(
      `${BASE}/api/v1/areas/${area.json('id')}`,
      JSON.stringify({ nombre: `Área de carga renombrada ${marca}` }),
      opciones('PATCH /areas/{id}', { headers: { 'If-Match': area.headers.Etag } }),
    );
    check(renombrada, { 'área editada 200': (r) => r.status === 200 });
  }

  sleep(1);
}
