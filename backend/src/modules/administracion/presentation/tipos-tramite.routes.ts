/**
 * Rutas de /tipos-tramite (T124). Los ofrecibles: cualquier usuario autenticado (FR-025); el
 * resto, solo el Administrador del sistema con el `requerirRol` inyectado (403 y ACCESO_DENEGADO,
 * FR-015). Van después de `autenticacion` y `cambioContrasenaObligatorio`; la protección CSRF es
 * global (T043).
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { TiposTramiteController } from './tipos-tramite.controller.js';
import {
  esquemaCondiciones,
  esquemaCrearTipo,
  esquemaEstadoTipo,
  esquemaFiltrosTipos,
  esquemaNombreTipo,
  esquemaVersiones,
} from './tipos-tramite.schema.js';

export function crearRutasTiposTramite(
  controlador: TiposTramiteController,
  requerirRol: RequerirRol,
) {
  const rutas = Router();
  const soloAdministrador = requerirRol('ADMINISTRADOR_SISTEMA');

  // Antes de /:id, para que "ofrecibles" no se tome como un id.
  rutas.get('/tipos-tramite/ofrecibles', controlador.ofrecibles);
  rutas.get(
    '/tipos-tramite',
    soloAdministrador,
    validar({ query: esquemaFiltrosTipos }),
    controlador.listar,
  );
  rutas.post(
    '/tipos-tramite',
    soloAdministrador,
    validar({ body: esquemaCrearTipo }),
    controlador.crear,
  );
  rutas.get('/tipos-tramite/:id', soloAdministrador, controlador.obtener);
  rutas.patch(
    '/tipos-tramite/:id',
    soloAdministrador,
    validar({ body: esquemaNombreTipo }),
    controlador.editar,
  );
  rutas.get(
    '/tipos-tramite/:id/condiciones',
    soloAdministrador,
    validar({ query: esquemaVersiones }),
    controlador.versiones,
  );
  rutas.put(
    '/tipos-tramite/:id/condiciones',
    soloAdministrador,
    validar({ body: esquemaCondiciones }),
    controlador.cambiarCondiciones,
  );
  rutas.put(
    '/tipos-tramite/:id/estado',
    soloAdministrador,
    validar({ body: esquemaEstadoTipo }),
    controlador.cambiarEstado,
  );
  return rutas;
}
