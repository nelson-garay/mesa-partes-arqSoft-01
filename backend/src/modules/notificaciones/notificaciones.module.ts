/**
 * Raíz de composición del módulo Notificaciones (T047; contracts/api-publica-modulos.md).
 * No publica rutas HTTP y no conoce a Recepción: envía lo que recibe (research D13).
 */
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import type { ModuloHistorial } from '../historial/index.js';
import { ConsultarEnviosUseCase } from './application/consultar-envios.use-case.js';
import { EnviarCorreoUseCase } from './application/enviar-correo.use-case.js';
import { ProgramarEnvioUseCase } from './application/programar-envio.use-case.js';
import { ReenviarUseCase } from './application/reenviar.use-case.js';
import type { EnvioCorreo } from './domain/envio-correo.port.js';
import type { MensajeCorreo } from './domain/mensaje-correo.js';
import type { ActorExplicito } from './domain/registro-historial.port.js';
import { AesGcmCifrador } from './infrastructure/aes-gcm.cifrador.js';
import { CorreoSmtpAdapter, type ConfigSmtp } from './infrastructure/correo-smtp.adapter.js';
import { registrarWorkerEnvios } from './infrastructure/enviar-correo.worker.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { PgbossColaEnvios } from './infrastructure/pgboss-cola-envios.js';
import { PostgresEnvioRepository } from './infrastructure/postgres-envio.repository.js';

export interface DependenciasNotificaciones {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  logger: Logger;
  reloj?: Reloj;
  /** Sin pg-boss, `programar()` falla: no hay envío posible. */
  tareas?: PgBoss;
  correo: ConfigSmtp;
  /** CLAVE_CIFRADO_NOTIFICACIONES (32 bytes); AAD = id del envío (research D13). */
  claveCifrado: Buffer;
  reintentos?: { limite: number; esperaSegundos: number; esperaMaximaSegundos?: number };
  /** Las pruebas usan otra cola para no mezclar trabajos. */
  nombreCola?: string;
  /** Sondeo del worker, en segundos (por defecto 2). */
  sondeoSegundos?: number;
  /** Envíos simultáneos del worker (NOTIFICACIONES_CONCURRENCIA; sin indicar, 1). */
  concurrencia?: number;
  /** Solo pruebas: reemplaza al adaptador SMTP. */
  envioCorreo?: EnvioCorreo;
}

export interface OpcionesProgramarPublicas {
  envioId?: string;
  actor?: ActorExplicito;
}

const sinPgBoss = () => new Error('Notificaciones necesita pg-boss (dependencia `tareas`)');

export function crearModuloNotificaciones(deps: DependenciasNotificaciones) {
  const reloj = deps.reloj ?? relojDelSistema;
  const envios = new PostgresEnvioRepository(deps.pool);
  const cifrador = new AesGcmCifrador(deps.claveCifrado);
  const historial = new HistorialAdapter(deps.historial);
  const cola = deps.tareas
    ? new PgbossColaEnvios(deps.tareas, deps.pool, {
        ...(deps.nombreCola ? { nombre: deps.nombreCola } : {}),
        reintentos: deps.reintentos ?? {
          limite: 7,
          esperaSegundos: 360,
          esperaMaximaSegundos: 21_600,
        },
      })
    : null;

  const programar = new ProgramarEnvioUseCase({
    envios,
    cifrador,
    cola: { encolar: (id) => (cola ? cola.encolar(id) : Promise.reject(sinPgBoss())) },
    historial,
    uow: deps.uow,
    reloj,
  });
  const enviar = new EnviarCorreoUseCase({
    envios,
    cifrador,
    correo: deps.envioCorreo ?? new CorreoSmtpAdapter(deps.correo),
    historial,
    uow: deps.uow,
    reloj,
    logger: deps.logger,
  });
  const reenviar = new ReenviarUseCase({ envios, programar, historial, uow: deps.uow });
  const consultar = new ConsultarEnviosUseCase(envios);

  return {
    /** Dentro de la unidad de trabajo de quien notifica (research D7). Registra NOTIFICACION_PROGRAMADA. */
    programar: (mensaje: MensajeCorreo, opciones: OpcionesProgramarPublicas = {}) =>
      programar.ejecutar(mensaje, opciones),
    /** Envíos de una referencia, del más reciente al más antiguo (FR-024). */
    enviosDe: (referencia: { tipo: string; id: string }) => consultar.de(referencia),
    /** Nuevo envío de uno FALLIDO, sin la clave (FR-017, FR-024). */
    reenviar: (
      envioId: string,
      mensaje: MensajeCorreo,
      opciones: { actor?: ActorExplicito } = {},
    ) => reenviar.ejecutar(envioId, mensaje, opciones),
    /** Crea la cola y registra su worker en este proceso (main.ts). */
    async registrarTareas(): Promise<void> {
      if (!deps.tareas || !cola) throw sinPgBoss();
      await cola.asegurarCola();
      await registrarWorkerEnvios(deps.tareas, cola.nombre, enviar, {
        ...(deps.sondeoSegundos === undefined ? {} : { sondeoSegundos: deps.sondeoSegundos }),
        ...(deps.concurrencia === undefined ? {} : { concurrencia: deps.concurrencia }),
      });
    },
  };
}

export type ModuloNotificaciones = ReturnType<typeof crearModuloNotificaciones>;
