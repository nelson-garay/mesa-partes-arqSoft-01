/**
 * Raíz de composición del módulo Reportes (T005, T032; contracts/api-publica-modulos.md): conteos de
 * expedientes por periodo y estado. Es una hoja: no importa de ningún otro módulo, ni siquiera su
 * `index.ts` (ADR-018, FR-022, regla `reportes-sin-modulos`); lo ajeno le llega por puertos que
 * `aplicacion.ts` inyecta. Lee las tablas de otros esquemas solo por su SQL propio de solo lectura.
 */
import type { Router } from 'express';
import type pg from 'pg';
import type { Reloj } from '../../shared/reloj.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { ConsultarReporteUseCase } from './application/consultar-reporte.use-case.js';
import type { NombresDeAreas } from './domain/puertos.js';
import { PostgresLecturaDeConteos } from './infrastructure/postgres-lectura-de-conteos.js';
import { ReportesController } from './presentation/reportes.controller.js';
import { crearRutasReportes } from './presentation/reportes.routes.js';

export interface DependenciasReportes {
  /** Lectura propia de solo lectura (ADR-018, ADR-019): el mismo rol de aplicación de todo el sistema. */
  pool: pg.Pool;
  reloj: Reloj;
  /** Lo crea `aplicacion.ts` con `crearRequerirRol`. */
  requerirRol: RequerirRol;
  /** Nombre de un área por id (`null` si no existe); lo implementa `aplicacion.ts` sobre Administración. */
  areas: NombresDeAreas;
}

export interface ModuloReportes {
  /** Rutas con sesión: se montan después de la autenticación y del cambio de contraseña obligatorio. */
  rutas: Router;
}

export function crearModuloReportes(deps: DependenciasReportes): ModuloReportes {
  const consultar = new ConsultarReporteUseCase({
    lectura: new PostgresLecturaDeConteos(deps.pool),
    reloj: deps.reloj,
    areas: deps.areas,
  });
  const controlador = new ReportesController(consultar);
  return {
    rutas: crearRutasReportes({ controlador, requerirRol: deps.requerirRol }),
  };
}
