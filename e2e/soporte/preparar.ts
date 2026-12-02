// Preparación global de Playwright: crea el administrador inicial con el mismo comando que usa
// el personal de TI (quickstart §1). Requiere el sistema levantado con una base NUEVA.
import { execSync } from 'node:child_process';
import { ADMIN, COMPOSE } from './datos.js';

export default function preparar(): void {
  const entrada = [ADMIN.usuario, ADMIN.nombre, ADMIN.area, ADMIN.claveInicial].join('\n') + '\n';
  try {
    execSync(`${COMPOSE} exec -T backend npm run -s crear-admin-inicial`, {
      input: entrada,
      stdio: ['pipe', 'inherit', 'pipe'],
    });
  } catch (error) {
    const detalle = (error as { stderr?: Buffer }).stderr?.toString() ?? String(error);
    throw new Error(
      'No se pudo crear el administrador de prueba. Las pruebas end-to-end necesitan una base ' +
        `nueva: ejecute "${COMPOSE} down -v" y vuelva a levantar el sistema.\n${detalle}`,
    );
  }
}
