/**
 * Raíz de composición del módulo Reportes (T005; contracts/api-publica-modulos.md): conteos de
 * expedientes por periodo y estado. Es una hoja: no importa de ningún otro módulo, ni siquiera su
 * `index.ts` (ADR-018, FR-022, regla `reportes-sin-modulos`); lo ajeno le llega por puertos que
 * `aplicacion.ts` inyecta. Lee las tablas de otros esquemas solo por su SQL propio de solo lectura.
 */
import { Router } from 'express';
import type pg from 'pg';
import type { Reloj } from '../../shared/reloj.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';

export interface DependenciasReportes {
  /** Lectura propia de solo lectura (ADR-018, ADR-019): el mismo rol de aplicación de todo el sistema. */
  pool: pg.Pool;
  reloj: Reloj;
  /** Lo crea `aplicacion.ts` con `crearRequerirRol`. */
  requerirRol: RequerirRol;
}

export interface ModuloReportes {
  /** Rutas con sesión: se montan después de la autenticación. */
  rutas: Router;
}

/** Fábrica vacía: las rutas y los casos de uso se cablean en las tareas siguientes. */
export function crearModuloReportes(deps: DependenciasReportes): ModuloReportes {
  void deps;
  return { rutas: Router() };
}
