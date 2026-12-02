/**
 * Rutas de /usuarios (T098). Todas son del Administrador del sistema (FR-014), con el
 * `requerirRol` que el módulo recibe por inyección: un intento de otro rol responde 403 y se
 * registra ACCESO_DENEGADO (FR-015). Van después de `autenticacion` y
 * `cambioContrasenaObligatorio`; la protección CSRF es global (T043).
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import { validar } from '../../../shared/http/validacion.middleware.js';
import type { UsuariosController } from './usuarios.controller.js';
import {
  esquemaAsignacion,
  esquemaCrearUsuario,
  esquemaEditarUsuario,
  esquemaEstadoUsuario,
  esquemaFiltrosUsuarios,
  esquemaReasignarContrasena,
} from './usuarios.schema.js';

export function crearRutasUsuarios(controlador: UsuariosController, requerirRol: RequerirRol) {
  const rutas = Router();
  const soloAdministrador = requerirRol('ADMINISTRADOR_SISTEMA');

  rutas.get(
    '/usuarios',
    soloAdministrador,
    validar({ query: esquemaFiltrosUsuarios }),
    controlador.listar,
  );
  rutas.post(
    '/usuarios',
    soloAdministrador,
    validar({ body: esquemaCrearUsuario }),
    controlador.crear,
  );
  rutas.get('/usuarios/:id', soloAdministrador, controlador.obtener);
  rutas.patch(
    '/usuarios/:id',
    soloAdministrador,
    validar({ body: esquemaEditarUsuario }),
    controlador.editar,
  );
  rutas.put(
    '/usuarios/:id/asignacion',
    soloAdministrador,
    validar({ body: esquemaAsignacion }),
    controlador.cambiarAsignacion,
  );
  rutas.get('/usuarios/:id/asignaciones', soloAdministrador, controlador.asignaciones);
  rutas.put(
    '/usuarios/:id/estado',
    soloAdministrador,
    validar({ body: esquemaEstadoUsuario }),
    controlador.cambiarEstado,
  );
  rutas.put(
    '/usuarios/:id/contrasena',
    soloAdministrador,
    validar({ body: esquemaReasignarContrasena }),
    controlador.reasignarContrasena,
  );
  return rutas;
}
