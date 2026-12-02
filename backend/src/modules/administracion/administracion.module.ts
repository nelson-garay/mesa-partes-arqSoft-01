/**
 * Raíz de composición del módulo Administración (T043). Crea las implementaciones concretas
 * (repositorios PostgreSQL, Argon2id, lista de bloqueadas, adaptador del historial) y las
 * inyecta en los casos de uso. Las rutas de sesión, usuarios, áreas y catálogo se agregan en
 * US1, US3, US4 y US5.
 */
import { Router } from 'express';
import type pg from 'pg';
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import type { Reloj } from '../../shared/reloj.js';
import type { ModuloHistorial } from '../historial/index.js';
import {
  CrearAdministradorInicialUseCase,
  type CrearAdministradorInicialCommand,
} from './application/crear-administrador-inicial.use-case.js';
import { PoliticaContrasena } from './domain/politica-contrasena.js';
import { ArchivoListaBloqueadas } from './infrastructure/archivo-lista-bloqueadas.js';
import { Argon2HashContrasena } from './infrastructure/argon2-hash-contrasena.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { PostgresAreaRepository } from './infrastructure/postgres-area.repository.js';
import { PostgresUsuarioRepository } from './infrastructure/postgres-usuario.repository.js';

export interface DependenciasAdministracion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento'>;
  reloj: Reloj;
  logger: Logger;
  contrasena: { minimo: number; argon2: { memoriaKib: number; iteraciones: number } };
  /** Lo crea main.ts con `crearRequerirRol`; lo usan las rutas protegidas (US3 a US5). */
  requerirRol?: RequerirRol;
  /** Carpeta de las listas de bloqueadas; por defecto `config/`. */
  directorioConfig?: string;
}

export async function crearModuloAdministracion(deps: DependenciasAdministracion) {
  const usuarios = new PostgresUsuarioRepository(deps.pool);
  const areas = new PostgresAreaRepository(deps.pool);
  const registroHistorial = new HistorialAdapter(deps.historial);
  const hash = new Argon2HashContrasena(deps.contrasena.argon2);
  const listaBloqueadas = await ArchivoListaBloqueadas.cargar(deps.directorioConfig);
  const politica = new PoliticaContrasena(listaBloqueadas, hash, deps.contrasena.minimo);

  const crearAdministradorInicial = new CrearAdministradorInicialUseCase(
    usuarios,
    areas,
    registroHistorial,
    politica,
    hash,
    deps.uow,
    deps.reloj,
  );

  const rutas = Router();

  return {
    /** Rutas del módulo bajo /api/v1 (se completan en US1, US3, US4 y US5). */
    rutas,
    /** Comando de instalación `crear-admin-inicial` (T044). */
    crearAdministradorInicial: (cmd: CrearAdministradorInicialCommand) =>
      crearAdministradorInicial.ejecutar(cmd),
  };
}

export type ModuloAdministracion = Awaited<ReturnType<typeof crearModuloAdministracion>>;
