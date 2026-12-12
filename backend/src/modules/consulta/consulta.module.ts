/**
 * Raíz de composición del módulo Consulta (T011; contracts/api-publica-modulos.md): el seguimiento
 * público del expediente con código y clave, y los contadores de intentos (historia 3).
 * Esqueleto de la fase 0: sin rutas ni casos de uso todavía. Es una hoja: ningún módulo lo importa.
 */
import { Router } from 'express';
import type pg from 'pg';
import type { ConfigConsulta } from '../../shared/config.js';
import type { ModuloHistorial } from '../historial/index.js';

export interface DependenciasConsulta {
  pool: pg.Pool;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  limites: ConfigConsulta;
}

export interface ModuloConsulta {
  /** Rutas públicas, sin sesión: se montan ANTES de la autenticación. Vacías hasta la fase 2. */
  rutasPublicas: Router;
}

export function crearModuloConsulta(_deps: DependenciasConsulta): ModuloConsulta {
  return { rutasPublicas: Router() };
}
