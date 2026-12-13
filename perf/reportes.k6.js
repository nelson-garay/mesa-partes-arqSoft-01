// T045 — Reportes con 20 usuarios virtuales durante 2 minutos (007, SC-001, SC-006; research D6):
//    5 Operadores de Mesa de Partes   (alcance global; la mitad filtra además por área)
//   10 Usuarios de área               (solo lo suyo)
//    3 Dirección General              (solo lo suyo)
//    2 Administradores del sistema    (global, solo conteos)
// Cada iteración sortea un periodo (día, mes o año) dentro de los 24 meses que carga
// `perf/precargar-reportes.sql` y pide `GET /reportes/expedientes`. No genera PDF (el PDF cada ~20 s
// va en `perf/reportes-informe.k6.js`, T066, solo si hay Fase 4).
//
//   k6 run perf/reportes.k6.js
//
// Antes: el sistema levantado con perf/.env.k6, `sembrar-perf` y las precargas, EN ESTE ORDEN:
//   perf/precargar-derivacion.sql, perf/precargar-respuestas.sql y perf/precargar-reportes.sql
//   (esta última da los 24 meses; sin ella el reporte se mide sobre ceros y NO vale como medición).
//
// Alcance por área sobre datos reales: los usuarios de área y de Dirección además comprueban que el
// total NO sea cero (si el alcance por área devolviera siempre ceros, la medición no valdría). La
// precarga reparte las derivaciones por la paridad del mes: la Oficina de atención recibe los meses a
// distancia IMPAR del actual (1, 3, 5…) y Dirección los de distancia PAR (2, 4, 6…); cada día 1 a 28 de
// cada mes tiene expedientes. Por eso esos usuarios sortean su periodo (día, mes o año, a partes
// iguales, igual que los demás) dentro de los meses que SU área tiene: la carga —usuarios virtuales,
// duración, ritmo y mezcla de periodos— no cambia. Hay que correr k6 el mismo mes en que se corrió la
// precarga: si el mes cambió, la paridad se invierte y el check «total distinto de cero» lo delata.
//
// Umbrales (SC-006): p(95) ≤ 2000 ms, máximo < 5000 ms y 0 fallos. Un 200 con todos los conteos
// (total = suma de los cuatro estados) es parte de la prueba: un 200 con datos incoherentes cuenta como
// fallo.
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { BASE, CABECERAS, CREDENCIALES } from './comun.js';

// Dos minutos por defecto (`DURACION` de comun.js es de 5 y aquí no se usa).
const DURACION_REPORTES = __ENV.DURACION || '2m';

export const options = {
  scenarios: {
    operadores: { executor: 'constant-vus', exec: 'operador', vus: 5, duration: DURACION_REPORTES },
    areas: { executor: 'constant-vus', exec: 'area', vus: 10, duration: DURACION_REPORTES },
    direccion: { executor: 'constant-vus', exec: 'direccion', vus: 3, duration: DURACION_REPORTES },
    administradores: {
      executor: 'constant-vus',
      exec: 'administrador',
      vus: 2,
      duration: DURACION_REPORTES,
    },
  },
  thresholds: {
    'http_req_duration{operacion:reporte}': ['p(95)<=2000', 'max<5000'],
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },
  insecureSkipTLSVerify: true,
  noCookiesReset: true,
};

const dos = (n) => String(n).padStart(2, '0');

/** Mes (AAAA-MM) a `atras` meses (1 a 24) del actual, como lo reparte la precarga. */
function mesAtras(atras) {
  const hoy = new Date();
  const total = hoy.getFullYear() * 12 + hoy.getMonth() - atras;
  return { anio: Math.floor(total / 12), mes: (total % 12) + 1 };
}

/**
 * Un periodo sorteado dentro de los 24 meses precargados: día, mes o año, a partes iguales. Con
 * `paridad` ('impar' o 'par') solo sortea los 12 meses a distancia impar o par del actual, que son los
 * que tienen derivaciones para el área de ese usuario (ver la cabecera).
 */
function periodoSorteado(paridad) {
  const atras =
    paridad === 'impar'
      ? 1 + 2 * Math.floor(Math.random() * 12)
      : paridad === 'par'
        ? 2 + 2 * Math.floor(Math.random() * 12)
        : 1 + Math.floor(Math.random() * 24);
  const { anio, mes } = mesAtras(atras);
  const tipo = ['DIA', 'MES', 'ANIO'][Math.floor(Math.random() * 3)];
  if (tipo === 'DIA') {
    return {
      periodo: 'DIA',
      valor: `${anio}-${dos(mes)}-${dos(1 + Math.floor(Math.random() * 28))}`,
    };
  }
  if (tipo === 'MES') return { periodo: 'MES', valor: `${anio}-${dos(mes)}` };
  return { periodo: 'ANIO', valor: String(anio) };
}

function iniciarSesion(cuenta) {
  const res = http.post(
    `${BASE}/api/v1/sesion`,
    JSON.stringify({ nombreUsuario: cuenta.nombreUsuario, contrasena: cuenta.contrasena }),
    { headers: CABECERAS, tags: { name: 'POST /sesion', operacion: 'sesion' } },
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

/**
 * `paridad` y `exigirDatos`: solo los usuarios de área y de Dirección. Con `exigirDatos`, un 200 con
 * total 0 cuenta como fallo (el alcance por área debe medirse sobre datos reales).
 */
function pedirReporte(extra = {}, { paridad, exigirDatos = false } = {}) {
  const { periodo, valor } = periodoSorteado(paridad);
  // k6 no trae URLSearchParams: la consulta se arma a mano.
  const consulta = Object.entries({ periodo, valor, ...extra })
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  const res = http.get(`${BASE}/api/v1/reportes/expedientes?${consulta}`, {
    headers: CABECERAS,
    tags: { name: 'GET /reportes/expedientes', operacion: 'reporte', periodo },
  });
  check(res, {
    'reporte 200': (r) => r.status === 200,
    'conteos coherentes': (r) => {
      if (r.status !== 200) return false;
      const c = r.json();
      const e = c.porEstado;
      return (
        c.total === e.RECIBIDO + e.EN_TRAMITE + e.RESPONDIDO + e.ARCHIVADO &&
        c.pendientes === e.RECIBIDO + e.EN_TRAMITE
      );
    },
    ...(exigirDatos
      ? { 'total distinto de cero': (r) => r.status === 200 && r.json().total > 0 }
      : {}),
  });
}

let conSesion = false;
function conCuenta(lista, nombre) {
  if (!conSesion) {
    iniciarSesion(cuentaDe(lista, nombre));
    conSesion = true;
  }
}

export function operador() {
  conCuenta(CREDENCIALES.operadores, 'operadores');
  // La mitad de las consultas del Operador filtra además por un área de prueba.
  const conArea = Math.random() < 0.5;
  const areaId = Math.random() < 0.5 ? CREDENCIALES.areaAtencionId : CREDENCIALES.areaDireccionId;
  pedirReporte(conArea && areaId ? { areaId } : {});
  sleep(1);
}

export function area() {
  conCuenta(CREDENCIALES.usuariosArea, 'usuarios de área');
  // Oficina de atención: meses a distancia impar.
  pedirReporte({}, { paridad: 'impar', exigirDatos: true });
  sleep(1);
}

export function direccion() {
  conCuenta(CREDENCIALES.direccion, 'usuarios de Dirección');
  // Dirección: meses a distancia par.
  pedirReporte({}, { paridad: 'par', exigirDatos: true });
  sleep(1);
}

export function administrador() {
  conCuenta(CREDENCIALES.administradores, 'administradores');
  pedirReporte();
  sleep(1);
}
