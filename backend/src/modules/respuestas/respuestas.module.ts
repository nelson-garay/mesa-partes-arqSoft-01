/**
 * Raíz de composición del módulo Respuestas (T011; contracts/api-publica-modulos.md): la respuesta
 * del área al administrado (historia 1) y la conformidad del voucher (historia 2, fase 5).
 * Esqueleto de la fase 0: sin rutas ni casos de uso todavía.
 */
import { Router } from 'express';
import type pg from 'pg';
import type { ConfigRespuestas } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import type { ModuloHistorial } from '../historial/index.js';

export interface DependenciasRespuestas {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  politica: ConfigRespuestas;
  /** Sin él no habrá rutas. */
  requerirRol?: RequerirRol;
}

export interface ModuloRespuestas {
  /** Rutas del personal (con sesión). Vacías hasta la fase 1. */
  rutas: Router;
}

export function crearModuloRespuestas(_deps: DependenciasRespuestas): ModuloRespuestas {
  return { rutas: Router() };
}
