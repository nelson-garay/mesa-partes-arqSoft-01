/**
 * Ruta del informe (T063; ADR-022): `GET /reportes/expedientes/informe`, solo Operador. Archivo propio:
 * `reportes.routes.ts` no se toca. El rol se exige con el `requerirRol` inyectado (403 y ACCESO_DENEGADO
 * en el historial); después se validan los filtros y solo entonces el caso de uso registra el evento.
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { GenerarInformeUseCase } from '../application/generar-informe.use-case.js';
import { InformeController } from './reportes.informe.controller.js';
import { esquemaFiltrosReporte } from './reportes.schemas.js';

export function crearRutasInforme(deps: {
  casoDeUso: GenerarInformeUseCase;
  requerirRol: RequerirRol;
}): Router {
  const controlador = new InformeController(deps.casoDeUso);
  const router = Router();
  router.get(
    '/reportes/expedientes/informe',
    deps.requerirRol('OPERADOR_MESA_PARTES'),
    validar({ query: esquemaFiltrosReporte }),
    controlador.generar,
  );
  return router;
}
