/**
 * Raíz de composición del módulo Recepción (T057; contracts/api-publica-modulos.md). En la
 * Fase 2 arma el núcleo común a las historias 1 y 2 (registro, almacén, validación de archivos,
 * cargo); las rutas llegan con cada historia.
 */
import path from 'node:path';
import { Router } from 'express';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import type { ConfigRecepcion } from '../../shared/config.js';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import { relojDelSistema, type Reloj } from '../../shared/reloj.js';
import type { ConsultaCatalogo } from '../administracion/index.js';
import type { ModuloHistorial } from '../historial/index.js';
import type { ModuloNotificaciones } from '../notificaciones/index.js';
import { RegistrarExpediente } from './application/registrar-expediente.js';
import { CalculadoraFechaPresentacion } from './domain/fecha-presentacion.js';
import { ArchivoCalendario } from './infrastructure/archivo-calendario.js';
import { Argon2HashClave } from './infrastructure/argon2-hash-clave.js';
import { CargoPdf } from './infrastructure/cargo-pdf.js';
import { CatalogoAdapter } from './infrastructure/catalogo.adapter.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { NotificacionesAdapter } from './infrastructure/notificaciones.adapter.js';
import { mensajeCargo } from './infrastructure/plantillas-correo.js';
import { PostgresAdjuntoRepository } from './infrastructure/postgres-adjunto.repository.js';
import { PostgresExpedienteRepository } from './infrastructure/postgres-expediente.repository.js';
import { ValidadorDocumentoArchivos } from './infrastructure/validador-documento.js';
import { VolumenAlmacenDocumentos } from './infrastructure/volumen-almacen-documentos.js';

export const INSTITUCION = 'IES Público Manuel Antonio Hierro Pozo';
const MB = 1024 * 1024;

export interface DependenciasRecepcion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  catalogo: Pick<ConsultaCatalogo, 'condicionOfrecible' | 'tiposOfrecibles'>;
  notificaciones: Pick<ModuloNotificaciones, 'programar' | 'enviosDe' | 'reenviar'>;
  config: ConfigRecepcion;
  /** Parámetros de Argon2id (los de las contraseñas, research D5). */
  argon2: { memoriaKib: number; iteraciones: number };
  logger: Logger;
  reloj?: Reloj;
  /** Sin él, las rutas del personal quedan vacías. */
  requerirRol?: RequerirRol;
  /** Limpieza de temporales y verificación de documentos (historias 1 y 3). */
  tareas?: PgBoss;
  /** Raíz del volumen `archivos` (por defecto /datos). */
  raizArchivos?: string;
  /** Carpeta de config/ (dias-no-habiles.txt); por defecto `config/`. */
  directorioConfig?: string;
}

export async function crearModuloRecepcion(deps: DependenciasRecepcion) {
  const reloj = deps.reloj ?? relojDelSistema;
  const raiz = deps.raizArchivos ?? '/datos';
  const calendario = await ArchivoCalendario.cargar(
    path.join(deps.directorioConfig ?? path.resolve('config'), 'dias-no-habiles.txt'),
    deps.config.horario,
  );
  const almacen = new VolumenAlmacenDocumentos(raiz);
  const expedientes = new PostgresExpedienteRepository(deps.pool);
  const adjuntos = new PostgresAdjuntoRepository(deps.pool);
  const historial = new HistorialAdapter(deps.historial);

  const registrar = new RegistrarExpediente({
    expedientes,
    adjuntos,
    almacen,
    catalogo: new CatalogoAdapter(deps.catalogo),
    notificador: new NotificacionesAdapter(deps.notificaciones),
    historial,
    hashClave: new Argon2HashClave(deps.argon2),
    generadorCargo: new CargoPdf(),
    calculadora: new CalculadoraFechaPresentacion(deps.config.fechaPresentacionModo, calendario),
    mensajeCargo,
    reloj,
    uow: deps.uow,
    logger: deps.logger,
    config: {
      codigoFormato: deps.config.codigoFormato,
      envioMaximoBytes: deps.config.envioMaximoMb * MB,
      institucion: INSTITUCION,
    },
  });
  const validador = new ValidadorDocumentoArchivos({
    maximoBytes: deps.config.adjuntoMaximoMb * MB,
    zipDescomprimidoMaximoBytes: deps.config.zipDescomprimidoMaximoMb * MB,
    zipArchivosMaximo: deps.config.zipArchivosMaximo,
  });

  return {
    /** Rutas /publico/*: se montan ANTES de `autenticacion` (llegan con la historia 1). */
    rutasPublicas: Router(),
    /** Rutas /recepcion/*: después de la autenticación (llegan con las historias 2 y 3). */
    rutas: Router(),
    /** Crea las carpetas del volumen; las tareas pg-boss llegan con las historias 1 y 3. */
    async registrarTareas(): Promise<void> {
      await almacen.prepararDirectorios();
    },
    /** Comando `verificar-documentos` (FR-009): llega con la historia 3 (T103). */
    verificarDocumentos(): Promise<{
      verificados: number;
      alterados: string[];
      faltantes: string[];
      huerfanos: string[];
    }> {
      return Promise.reject(
        new Error('La verificación de documentos llega con la historia 3 (T103)'),
      );
    },
    /** Lo usarán Derivación (003), Observaciones (004) y Respuestas y Consulta (005). */
    expedientes: {
      obtenerResumen: (codigo: string) => expedientes.obtenerResumen(codigo),
    },
    /** Núcleo común, para las historias 1 y 2 dentro del módulo. */
    nucleo: { registrar, validador, almacen, adjuntos, calendario },
  };
}

export type ModuloRecepcion = Awaited<ReturnType<typeof crearModuloRecepcion>>;
