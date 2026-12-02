/**
 * Rutas de /areas. Listarlas está permitido a cualquier usuario autenticado
 * (contracts/openapi.yaml › GET /areas); las modificaciones, solo al administrador, llegan con
 * T110 (US4). Van después de `autenticacion` y `cambioContrasenaObligatorio`.
 */
import { Router } from 'express';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { AreasController } from './areas.controller.js';
import { esquemaFiltrosAreas } from './areas.schema.js';

export function crearRutasAreas(controlador: AreasController) {
  const rutas = Router();
  rutas.get('/areas', validar({ query: esquemaFiltrosAreas }), controlador.listar);
  return rutas;
}
