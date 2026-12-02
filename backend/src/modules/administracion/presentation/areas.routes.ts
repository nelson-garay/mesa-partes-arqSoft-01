/**
 * Rutas de /areas (T110). Listar y leer: cualquier usuario autenticado (contracts/openapi.yaml ›
 * GET /areas). Registrar, editar y activar o desactivar: solo el Administrador del sistema, con el
 * `requerirRol` inyectado (403 y ACCESO_DENEGADO, FR-015). Van después de `autenticacion` y
 * `cambioContrasenaObligatorio`; la protección CSRF es global (T043).
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { AreasController } from './areas.controller.js';
import { esquemaEstadoArea, esquemaFiltrosAreas, esquemaNombreArea } from './areas.schema.js';

export function crearRutasAreas(controlador: AreasController, requerirRol: RequerirRol) {
  const rutas = Router();
  const soloAdministrador = requerirRol('ADMINISTRADOR_SISTEMA');

  rutas.get('/areas', validar({ query: esquemaFiltrosAreas }), controlador.listar);
  rutas.post('/areas', soloAdministrador, validar({ body: esquemaNombreArea }), controlador.crear);
  rutas.get('/areas/:id', controlador.obtener);
  rutas.patch(
    '/areas/:id',
    soloAdministrador,
    validar({ body: esquemaNombreArea }),
    controlador.editar,
  );
  rutas.put(
    '/areas/:id/estado',
    soloAdministrador,
    validar({ body: esquemaEstadoArea }),
    controlador.cambiarEstado,
  );
  return rutas;
}
