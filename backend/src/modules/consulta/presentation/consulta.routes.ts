/**
 * Rutas públicas de la consulta (T065; ADR-004, ADR-016): `/publico/seguimiento*`, sin sesión, con
 * código y clave en el CUERPO (nunca en la URL: FR-018). Se montan ANTES de la autenticación y cada
 * ruta se declara completa para que el router, montado en /api/v1, no atrape las demás.
 */
import { Router } from 'express';
import type { ConsultaController } from './consulta.controller.js';
import { cabecerasDeConsulta } from './consulta.controller.js';
import { origenDeLaConsulta } from './origen.middleware.js';

export function crearRutasConsulta(controlador: ConsultaController): Router {
  const router = Router();
  router.post(
    '/publico/seguimiento',
    cabecerasDeConsulta,
    origenDeLaConsulta,
    controlador.consultar,
  );
  router.post(
    '/publico/seguimiento/documentos/:documentoId',
    cabecerasDeConsulta,
    origenDeLaConsulta,
    controlador.descargar,
  );
  return router;
}
