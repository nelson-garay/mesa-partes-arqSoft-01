/**
 * Raíz de composición del módulo Historial (T034): crea las implementaciones concretas y las
 * conecta. La verificación de integridad, sus rutas y la tarea diaria llegan con US2 (T082).
 */
import type pg from 'pg';
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import { RegistrarEventoUseCase } from './application/registrar-evento.use-case.js';
import type { NuevoEvento } from './domain/evento.js';
import { ArchivoAncla } from './infrastructure/archivo-ancla.js';
import { PostgresEventoRepository } from './infrastructure/postgres-evento.repository.js';

export interface DependenciasHistorial {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  /** HISTORIAL_ANCLA_RUTA */
  rutaAncla: string;
  logger: Logger;
}

export function crearModuloHistorial(deps: DependenciasHistorial) {
  const registrarEvento = new RegistrarEventoUseCase(
    new PostgresEventoRepository(deps.pool),
    new ArchivoAncla(deps.rutaAncla, deps.logger),
    deps.uow,
  );

  return {
    /** Se inserta en la transacción vigente; si falla, se revierte todo. Tras confirmar, ancla. */
    registrarEvento: (evento: NuevoEvento) => registrarEvento.ejecutar(evento),
  };
}

export type ModuloHistorial = ReturnType<typeof crearModuloHistorial>;
