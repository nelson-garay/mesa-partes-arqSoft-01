// Configuración común de las pruebas k6 (T128, T138; SC-007).
//   BASE_URL  dirección del sistema (por defecto https://localhost, por Caddy)
//   ORIGEN    valor de la cabecera Origin; debe ser igual a ORIGEN_PERMITIDO (por defecto, BASE_URL)
//   DURACION  duración de la prueba (por defecto 5m, como pide SC-007)
// La protección CSRF es global (T043): toda petición lleva X-Requested-With y Origin.
export const BASE = (__ENV.BASE_URL || 'https://localhost').replace(/\/+$/, '');
export const ORIGEN = __ENV.ORIGEN || BASE;
export const DURACION = __ENV.DURACION || '5m';

export const CABECERAS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'mesa-partes',
  Origin: ORIGEN,
};

/** Credenciales que escribe `sembrar-perf` (T127); el archivo no se versiona. */
export const CREDENCIALES = JSON.parse(open('./credenciales.json'));

/** Opciones de una petición con su nombre para las métricas (sin ids en la URL). */
export function opciones(nombre, extra = {}) {
  return { headers: { ...CABECERAS, ...(extra.headers || {}) }, tags: { name: nombre } };
}
