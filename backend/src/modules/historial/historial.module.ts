/**
 * Raíz de composición del módulo Historial (T034, T082): crea las implementaciones concretas y
 * las conecta. Expone el registro de eventos (FR-030), las alertas pendientes que Administración
 * muestra a los administradores al iniciar sesión, las rutas de la verificación a pedido y el
 * registro de la tarea diaria en pg-boss (research D3).
 */
import { Router } from 'express';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import { RegistrarEventoUseCase } from './application/registrar-evento.use-case.js';
import { RevisarAlertaUseCase } from './application/revisar-alerta.use-case.js';
import { SolicitarVerificacionUseCase } from './application/solicitar-verificacion.use-case.js';
import { VerificarIntegridadUseCase } from './application/verificar-integridad.use-case.js';
import type { NuevoEvento } from './domain/evento.js';
import type { PlanificadorTareas } from './domain/planificador-tareas.port.js';
import { ArchivoAncla } from './infrastructure/archivo-ancla.js';
import { PgBossPlanificador } from './infrastructure/pgboss-planificador.js';
import { PostgresEventoRepository } from './infrastructure/postgres-evento.repository.js';
import { PostgresVerificacionRepository } from './infrastructure/postgres-verificacion.repository.js';
import { HistorialController, aAlertaJson } from './presentation/historial.controller.js';
import { crearRutasHistorial } from './presentation/historial.routes.js';

export interface DependenciasHistorial {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  /** HISTORIAL_ANCLA_RUTA */
  rutaAncla: string;
  logger: Logger;
  reloj?: Reloj;
  /** Lo crea la composición con `crearRequerirRol`; sin él, el módulo no expone rutas. */
  requerirRol?: RequerirRol;
  /** pg-boss ya iniciado; lo necesitan la verificación a pedido y `registrarTareas()`. */
  tareas?: PgBoss;
  /** HISTORIAL_VERIFICACION_CRON (por defecto, todos los días a las 02:00, America/Lima). */
  cronVerificacion?: string;
  /** Sondeo del consumidor de pg-boss, en segundos (por defecto 2). */
  sondeoTareasSegundos?: number;
}

const sinPgBoss = (): Error =>
  new Error('La verificación de integridad necesita pg-boss (dependencia `tareas`)');

export function crearModuloHistorial(deps: DependenciasHistorial) {
  const reloj = deps.reloj ?? relojDelSistema;
  const ancla = new ArchivoAncla(deps.rutaAncla, deps.logger);
  const verificaciones = new PostgresVerificacionRepository(deps.pool);

  const registrar = new RegistrarEventoUseCase(
    new PostgresEventoRepository(deps.pool),
    ancla,
    deps.uow,
  );
  const historial = { registrarEvento: (evento: NuevoEvento) => registrar.ejecutar(evento) };

  const verificar = new VerificarIntegridadUseCase({
    verificaciones,
    ancla,
    historial,
    uow: deps.uow,
    reloj,
    logger: deps.logger,
  });

  const planificadorPgBoss = deps.tareas
    ? new PgBossPlanificador(deps.tareas, {
        cron: deps.cronVerificacion ?? '0 2 * * *',
        ...(deps.sondeoTareasSegundos === undefined
          ? {}
          : { sondeoSegundos: deps.sondeoTareasSegundos }),
      })
    : null;
  const planificador: PlanificadorTareas = planificadorPgBoss ?? {
    encolarVerificacion: () => Promise.reject(sinPgBoss()),
  };

  const solicitar = new SolicitarVerificacionUseCase({ verificaciones, planificador, verificar });
  const revisar = new RevisarAlertaUseCase({ verificaciones, historial, uow: deps.uow, reloj });

  const rutas = deps.requerirRol
    ? crearRutasHistorial(
        new HistorialController(solicitar, revisar, verificaciones),
        deps.requerirRol,
      )
    : Router();

  return {
    /** Se inserta en la transacción vigente; si falla, se revierte todo. Tras confirmar, ancla. */
    registrarEvento: historial.registrarEvento,

    /** Alertas de integridad sin revisar (FR-029), en la forma del contrato (AlertaIntegridad). */
    alertasPendientes: async () => (await verificaciones.alertasPendientes()).map(aAlertaJson),

    /** POST/GET /historial/verificaciones y POST /historial/alertas/{id}/revision. */
    rutas,

    /**
     * Cierra en ERROR las verificaciones interrumpidas por un reinicio, programa la tarea diaria
     * y registra el consumidor de pg-boss dentro de este proceso (research D3).
     */
    async registrarTareas(): Promise<void> {
      if (!planificadorPgBoss) throw sinPgBoss();
      const interrumpidas = await verificar.recuperarInterrumpidas();
      if (interrumpidas > 0) {
        deps.logger.warn(
          { interrumpidas },
          'Verificaciones de integridad interrumpidas por un reinicio: terminan en ERROR',
        );
      }
      await planificadorPgBoss.registrar({
        aPedido: (id) => verificar.ejecutar(id),
        programada: (idTrabajo) => verificar.ejecutarProgramada(idTrabajo),
      });
    },
  };
}

export type ModuloHistorial = ReturnType<typeof crearModuloHistorial>;
export type AlertaIntegridadJson = Awaited<
  ReturnType<ModuloHistorial['alertasPendientes']>
>[number];
