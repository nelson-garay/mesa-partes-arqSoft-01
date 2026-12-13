/**
 * Raíz de composición del módulo Reportes (T005, T032, T063; contracts/api-publica-modulos.md): conteos
 * de expedientes por periodo y estado, y su informe PDF. Es una hoja: no importa de ningún otro módulo,
 * ni siquiera su `index.ts` (ADR-018, FR-022, regla `reportes-sin-modulos`); lo ajeno le llega por
 * puertos que `aplicacion.ts` inyecta. Lee las tablas de otros esquemas solo por su SQL propio de solo
 * lectura.
 */
import type { Router } from 'express';
import type pg from 'pg';
import type { Reloj } from '../../shared/reloj.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { ConsultarReporteUseCase } from './application/consultar-reporte.use-case.js';
import { GenerarInformeUseCase } from './application/generar-informe.use-case.js';
import type { NombresDeAreas, RegistroHistorial } from './domain/puertos.js';
import { InformePdf } from './infrastructure/informe-pdf.js';
import { PostgresLecturaDeConteos } from './infrastructure/postgres-lectura-de-conteos.js';
import { ReportesController } from './presentation/reportes.controller.js';
import { crearRutasInforme } from './presentation/reportes.informe.routes.js';
import { crearRutasReportes } from './presentation/reportes.routes.js';

export interface DependenciasReportes {
  /** Lectura propia de solo lectura (ADR-018, ADR-019): el mismo rol de aplicación de todo el sistema. */
  pool: pg.Pool;
  reloj: Reloj;
  /** Lo crea `aplicacion.ts` con `crearRequerirRol`. */
  requerirRol: RequerirRol;
  /** Nombre de un área por id (`null` si no existe); lo implementa `aplicacion.ts` sobre Administración. */
  areas: NombresDeAreas;
  /** Fase 4 (ADR-022): anexa el evento del informe; adaptador de `aplicacion.ts` sobre Historial. */
  historial?: RegistroHistorial;
  /** Fase 4: nombre de la institución para el encabezado del informe; la inyecta `aplicacion.ts`. */
  institucion?: string;
}

export interface ModuloReportes {
  /** Rutas con sesión: se montan después de la autenticación y del cambio de contraseña obligatorio. */
  rutas: Router;
}

export function crearModuloReportes(deps: DependenciasReportes): ModuloReportes {
  const lectura = new PostgresLecturaDeConteos(deps.pool);
  const consultar = new ConsultarReporteUseCase({
    lectura,
    reloj: deps.reloj,
    areas: deps.areas,
  });
  const controlador = new ReportesController(consultar);
  const rutas = crearRutasReportes({ controlador, requerirRol: deps.requerirRol });

  // Enganche de la Fase 4 (reversible): el informe solo se monta si hay con qué auditarlo y rotularlo.
  if (deps.historial && deps.institucion) {
    rutas.use(
      crearRutasInforme({
        casoDeUso: new GenerarInformeUseCase({
          lectura,
          reloj: deps.reloj,
          areas: deps.areas,
          historial: deps.historial,
          generador: new InformePdf(),
          institucion: deps.institucion,
        }),
        requerirRol: deps.requerirRol,
      }),
    );
  }
  return { rutas };
}
