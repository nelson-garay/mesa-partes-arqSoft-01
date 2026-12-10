// Preparación global de Playwright: crea el administrador inicial con el mismo comando que usa
// el personal de TI (quickstart §1). Requiere el sistema levantado con una base NUEVA.
import { execSync } from 'node:child_process';
import {
  ADMIN,
  COMPOSE,
  COSTO_DEL_TIPO,
  OPERADOR,
  RAIZ_REPO,
  TIPO_CON_COSTO,
  TIPO_GRATUITO,
  USUARIO_AREA,
} from './datos.js';
import { prepararDerivacion } from './derivacion.js';
import { crearTipoTramite, crearUsuarioConRol } from './sistema.js';

const SALTO = String.fromCharCode(10);

export default function preparar(): void {
  const entrada = [ADMIN.usuario, ADMIN.nombre, ADMIN.area, ADMIN.claveInicial].join('\n') + '\n';
  try {
    execSync(`${COMPOSE} exec -T backend npm run -s crear-admin-inicial`, {
      input: entrada,
      cwd: RAIZ_REPO,
      stdio: ['pipe', 'inherit', 'pipe'],
    });
  } catch (error) {
    const detalle = (error as { stderr?: Buffer }).stderr?.toString().trim() || String(error);
    throw new Error(
      `No se pudo crear el administrador de prueba. Detalle de "${COMPOSE} exec":${SALTO}${detalle}${SALTO}${SALTO}` +
        'Si el detalle indica que el administrador ya existe, las pruebas end-to-end necesitan ' +
        `una base nueva: ejecute "${COMPOSE} down -v" y vuelva a levantar el sistema.`,
    );
  }
  crearUsuarioConRol(
    OPERADOR.usuario,
    OPERADOR.nombre,
    OPERADOR.clave,
    ADMIN.usuario,
    'OPERADOR_MESA_PARTES',
  );
  crearUsuarioConRol(
    USUARIO_AREA.usuario,
    USUARIO_AREA.nombre,
    USUARIO_AREA.clave,
    ADMIN.usuario,
    'USUARIO_AREA',
  );
  // Antes de que cualquier test cargue el catálogo público (queda en caché 5 minutos).
  crearTipoTramite(TIPO_GRATUITO, 0, ADMIN.usuario);
  crearTipoTramite(TIPO_CON_COSTO, COSTO_DEL_TIPO, ADMIN.usuario);
  // 003: áreas, su personal y un tipo con área destino.
  prepararDerivacion();
}
