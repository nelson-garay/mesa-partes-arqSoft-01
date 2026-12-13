/**
 * Rutas del reporte (T031; contracts/openapi.yaml): `GET /reportes/expedientes` para los cuatro roles
 * con sesión. Se declara completa para que el router, montado en /api/v1, no atrape otras rutas. El rol
 * se exige con el `requerirRol` inyectado: una denegación responde 403 y queda `ACCESO_DENEGADO` (001).
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { ReportesController } from './reportes.controller.js';
import { esquemaFiltrosReporte } from './reportes.schemas.js';

export function crearRutasReportes(deps: {
  controlador: ReportesController;
  requerirRol: RequerirRol;
}): Router {
  const router = Router();
  router.get(
    '/reportes/expedientes',
    deps.requerirRol(
      'OPERADOR_MESA_PARTES',
      'USUARIO_AREA',
      'DIRECCION_GENERAL',
      'ADMINISTRADOR_SISTEMA',
    ),
    validar({ query: esquemaFiltrosReporte }),
    deps.controlador.consultar,
  );
  return router;
}
