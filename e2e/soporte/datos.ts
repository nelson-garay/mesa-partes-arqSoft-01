import { fileURLToPath } from 'node:url';

// Datos de prueba de las pruebas end-to-end. No son secretos: solo existen en la base
// descartable que levanta la CI (o la que se levante a propósito para estas pruebas).
export const ADMIN = {
  usuario: process.env.E2E_ADMIN_USUARIO ?? 'admin.e2e',
  nombre: 'Administración E2E',
  area: 'Tecnologías de la Información',
  claveInicial: process.env.E2E_ADMIN_CLAVE ?? 'clave inicial para las pruebas e2e',
  claveNueva: 'mi frase nueva para las pruebas e2e',
};

/** Prefijo para ejecutar comandos de Compose (p. ej., "docker compose -p otro --env-file x"). */
export const COMPOSE = process.env.E2E_COMPOSE ?? 'docker compose';

/**
 * Raíz del repositorio, calculada desde este archivo (e2e/soporte/ → ../..). Los `docker compose`
 * se ejecutan SIEMPRE desde aquí: así `docker-compose.yml`, `.env` y un COMPOSE_FILE relativo
 * (como el de la CI) se resuelven igual en local y en la CI, sin importar desde qué carpeta se
 * lance Playwright (la CI lo lanza desde e2e/).
 */
export const RAIZ_REPO = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Tipos de trámite del portal público, sembrados UNA vez en la preparación global (preparar.ts).
 * Se insertan por SQL, que no invalida la caché del catálogo público (5 min, ADR-006): si se
 * crearan dentro de un test, otro test que ya hubiera cargado el catálogo no los vería.
 */
export const TIPO_GRATUITO = 'Constancia gratuita E2E';
export const TIPO_CON_COSTO = 'Duplicado de diploma E2E';
export const COSTO_DEL_TIPO = 25;

/**
 * Personal sembrado UNA vez en la preparación global (preparar.ts): un Operador de Mesa de Partes
 * (registro presencial y bandeja) y un usuario de área, que no puede usar esas funciones.
 */
export const OPERADOR = {
  usuario: 'mesa.operador.e2e',
  nombre: 'Operadora E2E',
  clave: 'frase larga de la operadora e2e',
  /** Nace en el área del administrador y no se mueve: es el origen de lo que deriva (003). */
  area: ADMIN.area,
};
export const USUARIO_AREA = {
  usuario: 'mesa.area.e2e',
  nombre: 'Usuario de Área E2E',
  clave: 'frase larga del usuario de area e2e',
};
