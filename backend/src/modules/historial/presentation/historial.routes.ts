/**
 * Rutas de /historial (T081). Todas son del Administrador del sistema (FR-014, FR-029), con el
 * `requerirRol` que el módulo recibe por inyección (registra ACCESO_DENEGADO, FR-015). Van
 * después de `autenticacion` y `cambioContrasenaObligatorio`; la protección CSRF es global.
 */
import { Router } from 'express';
import type { RequerirRol } from '../../../shared/http/autorizacion.middleware.js';
import type { HistorialController } from './historial.controller.js';

export function crearRutasHistorial(controlador: HistorialController, requerirRol: RequerirRol) {
  const rutas = Router();
  const soloAdministrador = requerirRol('ADMINISTRADOR_SISTEMA');
  rutas.post('/historial/verificaciones', soloAdministrador, controlador.solicitarVerificacion);
  rutas.get('/historial/verificaciones/:id', soloAdministrador, controlador.obtenerVerificacion);
  rutas.post('/historial/alertas/:id/revision', soloAdministrador, controlador.revisarAlerta);
  return rutas;
}
