/**
 * Raíz de composición del módulo Administración (T043, T065, T099). Crea las implementaciones
 * concretas (repositorios PostgreSQL, Argon2id, lista de bloqueadas, adaptador del historial) y
 * las inyecta en los casos de uso. Rutas: sesión (US1), usuarios (US3) y el listado de áreas que
 * usa el formulario de usuarios; la gestión de áreas y el catálogo llegan en US4 y US5.
 */
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import type pg from 'pg';
import type { Logger } from 'pino';
import type { UnidadDeTrabajo } from '../../shared/db/unidad-de-trabajo.js';
import type { RequerirRol } from '../../shared/http/autorizacion.middleware.js';
import type { VerificadorSesion } from '../../shared/http/sesion.js';
import type { Reloj } from '../../shared/reloj.js';
import type { ModuloHistorial } from '../historial/index.js';
import { CambiarAsignacionUseCase } from './application/cambiar-asignacion.use-case.js';
import { CambiarEstadoAreaUseCase } from './application/cambiar-estado-area.use-case.js';
import { CambiarContrasenaUseCase } from './application/cambiar-contrasena.use-case.js';
import { CambiarEstadoUsuarioUseCase } from './application/cambiar-estado-usuario.use-case.js';
import { CerrarSesionUseCase } from './application/cerrar-sesion.use-case.js';
import { ConsultarUsuariosUseCase } from './application/consultar-usuarios.use-case.js';
import { CrearAreaUseCase } from './application/crear-area.use-case.js';
import { CrearUsuarioUseCase } from './application/crear-usuario.use-case.js';
import { EditarAreaUseCase } from './application/editar-area.use-case.js';
import { EditarUsuarioUseCase } from './application/editar-usuario.use-case.js';
import { ReasignarContrasenaUseCase } from './application/reasignar-contrasena.use-case.js';
import {
  CrearAdministradorInicialUseCase,
  type CrearAdministradorInicialCommand,
} from './application/crear-administrador-inicial.use-case.js';
import { IniciarSesionUseCase } from './application/iniciar-sesion.use-case.js';
import { VerificarSesionUseCase } from './application/verificar-sesion.use-case.js';
import { PoliticaBloqueo } from './domain/politica-bloqueo.js';
import { PoliticaContrasena } from './domain/politica-contrasena.js';
import { ArchivoListaBloqueadas } from './infrastructure/archivo-lista-bloqueadas.js';
import { Argon2HashContrasena } from './infrastructure/argon2-hash-contrasena.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { PostgresAreaRepository } from './infrastructure/postgres-area.repository.js';
import { PostgresSesionRepository } from './infrastructure/postgres-sesion.repository.js';
import { PostgresUsuarioRepository } from './infrastructure/postgres-usuario.repository.js';
import { AreasController } from './presentation/areas.controller.js';
import { crearRutasAreas } from './presentation/areas.routes.js';
import { SesionController } from './presentation/sesion.controller.js';
import { crearRutasSesion } from './presentation/sesion.routes.js';
import { UsuariosController } from './presentation/usuarios.controller.js';
import { crearRutasUsuarios } from './presentation/usuarios.routes.js';

export interface DependenciasAdministracion {
  pool: pg.Pool;
  uow: UnidadDeTrabajo;
  historial: Pick<ModuloHistorial, 'registrarEvento' | 'alertasPendientes'>;
  reloj: Reloj;
  logger: Logger;
  contrasena: { minimo: number; argon2: { memoriaKib: number; iteraciones: number } };
  sesion: { inactividadMinutos: number; duracionMaximaHoras: number; limitePorIp: number };
  bloqueo: { intentos: number; minutos: number };
  /** Lo crea main.ts con `crearRequerirRol`; lo usan las rutas protegidas (US3 a US5). */
  requerirRol?: RequerirRol;
  /** Carpeta de las listas de bloqueadas; por defecto `config/`. */
  directorioConfig?: string;
}

/**
 * Puerto ConsultaAreas del diseño de referencia (T111): lo usarán Derivación y otros módulos.
 * Un id que no es un uuid se trata como inexistente.
 */
export interface ConsultaAreas {
  existeActiva(areaId: string): Promise<boolean>;
  obtener(areaId: string): Promise<{ id: string; nombre: string; activa: boolean } | null>;
}

export async function crearModuloAdministracion(deps: DependenciasAdministracion) {
  const usuarios = new PostgresUsuarioRepository(deps.pool);
  const areas = new PostgresAreaRepository(deps.pool);
  const sesiones = new PostgresSesionRepository(deps.pool);
  const historial = new HistorialAdapter(deps.historial);
  const hash = new Argon2HashContrasena(deps.contrasena.argon2);
  const listaBloqueadas = await ArchivoListaBloqueadas.cargar(deps.directorioConfig);
  const politica = new PoliticaContrasena(listaBloqueadas, hash, deps.contrasena.minimo);
  // Para usuarios inexistentes se verifica contra este hash: mismo costo, mismo tiempo (FR-006).
  const hashDeRelleno = await hash.calcular(randomBytes(24).toString('base64url'));

  const crearAdministradorInicial = new CrearAdministradorInicialUseCase(
    usuarios,
    areas,
    historial,
    politica,
    hash,
    deps.uow,
    deps.reloj,
  );
  const iniciarSesion = new IniciarSesionUseCase({
    usuarios,
    sesiones,
    historial,
    alertas: historial,
    hash,
    bloqueo: new PoliticaBloqueo(deps.bloqueo.intentos, deps.bloqueo.minutos),
    uow: deps.uow,
    reloj: deps.reloj,
    duracionMaximaHoras: deps.sesion.duracionMaximaHoras,
    hashDeRelleno,
  });
  const verificarSesion = new VerificarSesionUseCase({
    sesiones,
    historial,
    uow: deps.uow,
    reloj: deps.reloj,
    inactividadMinutos: deps.sesion.inactividadMinutos,
  });
  const cerrarSesion = new CerrarSesionUseCase({
    sesiones,
    historial,
    uow: deps.uow,
    reloj: deps.reloj,
  });
  const cambiarContrasena = new CambiarContrasenaUseCase({
    usuarios,
    sesiones,
    historial,
    hash,
    politica,
    uow: deps.uow,
    reloj: deps.reloj,
  });

  // Gestión de usuarios (T099, US3).
  const usuariosController = new UsuariosController({
    consultar: new ConsultarUsuariosUseCase({ usuarios, historial, uow: deps.uow }),
    crear: new CrearUsuarioUseCase({
      usuarios,
      areas,
      historial,
      politica,
      hash,
      uow: deps.uow,
      reloj: deps.reloj,
    }),
    editar: new EditarUsuarioUseCase({ usuarios, historial, uow: deps.uow }),
    cambiarAsignacion: new CambiarAsignacionUseCase({
      usuarios,
      areas,
      historial,
      uow: deps.uow,
      reloj: deps.reloj,
    }),
    cambiarEstado: new CambiarEstadoUsuarioUseCase({
      usuarios,
      sesiones,
      historial,
      uow: deps.uow,
      reloj: deps.reloj,
    }),
    reasignarContrasena: new ReasignarContrasenaUseCase({
      usuarios,
      sesiones,
      historial,
      politica,
      hash,
      uow: deps.uow,
      reloj: deps.reloj,
    }),
  });

  const rutasSesion = crearRutasSesion(
    new SesionController(iniciarSesion, cerrarSesion, cambiarContrasena, historial),
    { limitePorIp: deps.sesion.limitePorIp },
  );
  const rutas = Router();
  rutas.use(rutasSesion.protegidas);
  // Gestión de áreas (T110, US4): listar y leer, cualquier usuario autenticado; modificar, solo
  // el administrador.
  const areasController = new AreasController({
    areas,
    crear: new CrearAreaUseCase({ areas, historial, uow: deps.uow }),
    editar: new EditarAreaUseCase({ areas, historial, uow: deps.uow }),
    cambiarEstado: new CambiarEstadoAreaUseCase({ areas, historial, uow: deps.uow }),
  });
  // Sin `requerirRol` (p. ej., el comando crear-admin-inicial) no hay rutas protegidas por rol.
  if (deps.requerirRol) {
    rutas.use(crearRutasAreas(areasController, deps.requerirRol));
    rutas.use(crearRutasUsuarios(usuariosController, deps.requerirRol));
  }

  const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const leerArea = (areaId: string) =>
    FORMATO_UUID.test(areaId) ? areas.obtener(areaId) : Promise.resolve(null);
  const consultaAreas: ConsultaAreas = {
    async existeActiva(areaId) {
      return (await leerArea(areaId))?.activa ?? false;
    },
    async obtener(areaId) {
      const area = await leerArea(areaId);
      return area ? { id: area.id, nombre: area.nombre, activa: area.activa } : null;
    },
  };

  const verificadorSesion: VerificadorSesion = {
    verificar: (token) => verificarSesion.verificar(token),
  };

  return {
    /** Rutas sin sesión (POST /sesion); van antes del middleware de autenticación. */
    rutasPublicas: rutasSesion.publicas,
    /** Rutas con sesión bajo /api/v1 (se completan en US3, US4 y US5). */
    rutas,
    /** Implementación de VerificadorSesion para el middleware de src/shared/http. */
    verificadorSesion,
    /** Consulta de áreas para otros módulos (T111; contracts/api-publica-modulos.md). */
    areas: consultaAreas,
    /** Comando de instalación `crear-admin-inicial` (T044). */
    crearAdministradorInicial: (cmd: CrearAdministradorInicialCommand) =>
      crearAdministradorInicial.ejecutar(cmd),
  };
}

export type ModuloAdministracion = Awaited<ReturnType<typeof crearModuloAdministracion>>;
