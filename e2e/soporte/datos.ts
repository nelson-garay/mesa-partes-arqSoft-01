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
