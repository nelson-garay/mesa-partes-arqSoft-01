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
import type { AlmacenCache } from '../../shared/cache.js';
import { CambiarAsignacionUseCase } from './application/cambiar-asignacion.use-case.js';
import { CambiarEstadoAreaUseCase } from './application/cambiar-estado-area.use-case.js';
import { CambiarCondicionesUseCase } from './application/cambiar-condiciones.use-case.js';
import { CambiarContrasenaUseCase } from './application/cambiar-contrasena.use-case.js';
import { CambiarEstadoTipoTramiteUseCase } from './application/cambiar-estado-tipo-tramite.use-case.js';
import { CambiarEstadoUsuarioUseCase } from './application/cambiar-estado-usuario.use-case.js';
import { CerrarSesionUseCase } from './application/cerrar-sesion.use-case.js';
import { ConsultarCatalogoUseCase } from './application/consultar-catalogo.use-case.js';
import { clienteActual } from '../../shared/db/pool.js';
import { ConsultarUsuariosUseCase } from './application/consultar-usuarios.use-case.js';
import { CrearAreaUseCase } from './application/crear-area.use-case.js';
import { CrearTipoTramiteUseCase } from './application/crear-tipo-tramite.use-case.js';
import { CrearUsuarioUseCase } from './application/crear-usuario.use-case.js';
import { EditarAreaUseCase } from './application/editar-area.use-case.js';
import { EditarTipoTramiteUseCase } from './application/editar-tipo-tramite.use-case.js';
import { EditarUsuarioUseCase } from './application/editar-usuario.use-case.js';
import { SembrarUsuariosPerfUseCase } from './application/sembrar-usuarios-perf.use-case.js';
import { ReasignarContrasenaUseCase } from './application/reasignar-contrasena.use-case.js';
import {
  CrearAdministradorInicialUseCase,
  type CrearAdministradorInicialCommand,
} from './application/crear-administrador-inicial.use-case.js';
import { IniciarSesionUseCase } from './application/iniciar-sesion.use-case.js';
import { VerificarSesionUseCase } from './application/verificar-sesion.use-case.js';
import type { CondicionesTipoTramite } from './domain/condiciones-tipo-tramite.js';
import { PoliticaBloqueo } from './domain/politica-bloqueo.js';
import { PoliticaContrasena } from './domain/politica-contrasena.js';
import { ArchivoListaBloqueadas } from './infrastructure/archivo-lista-bloqueadas.js';
import { Argon2HashContrasena } from './infrastructure/argon2-hash-contrasena.js';
import {
  CachedAreasRepository,
  CachedCatalogoRepository,
} from './infrastructure/cached-catalogo.repository.js';
import { HistorialAdapter } from './infrastructure/historial.adapter.js';
import { PostgresAreaRepository } from './infrastructure/postgres-area.repository.js';
import { PostgresSesionRepository } from './infrastructure/postgres-sesion.repository.js';
import { PostgresTipoTramiteRepository } from './infrastructure/postgres-tipo-tramite.repository.js';
import { PostgresUsuarioRepository } from './infrastructure/postgres-usuario.repository.js';
import { AreasController } from './presentation/areas.controller.js';
import { crearRutasAreas } from './presentation/areas.routes.js';
import { SesionController } from './presentation/sesion.controller.js';
import { crearRutasSesion } from './presentation/sesion.routes.js';
import { TiposTramiteController } from './presentation/tipos-tramite.controller.js';
import type { DerivacionesPendientesDeArea } from './domain/derivaciones-pendientes.port.js';
import { crearRutasTiposTramite } from './presentation/tipos-tramite.routes.js';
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
  /** Caché del catálogo (Redis, ADR-006). Sin ella se lee siempre de PostgreSQL. */
  cache?: AlmacenCache;
  /** PERF_SIEMBRA=1: habilita el comando sembrar-perf (T127). Nunca en producción. */
  perfSiembra?: boolean;
  /**
   * 003 (ADR-015): derivaciones que requieren acción en un área; no se desactiva si hay alguna
   * (research D16; alcance [PENDIENTE] de validación). Obligatoria: sin ella la regla se perdería.
   */
  derivacionesPendientes: DerivacionesPendientesDeArea;
}

/**
 * Puerto ConsultaAreas del diseño de referencia (T111): lo usarán Derivación y otros módulos.
 * Un id que no es un uuid se trata como inexistente.
 */
export interface ConsultaAreas {
  existeActiva(areaId: string): Promise<boolean>;
  obtener(areaId: string): Promise<{ id: string; nombre: string; activa: boolean } | null>;
  /** Las activas, ordenadas por nombre (003: destinos de una derivación). */
  listarActivas(): Promise<Array<{ id: string; nombre: string }>>;
  /**
   * Dentro de una transacción: lee las áreas con FOR SHARE, sin caché, para que no se desactiven
   * mientras se deriva hacia ellas (003, research D16). Las que no existen no aparecen.
   */
  bloquearActivas(
    areaIds: string[],
  ): Promise<Array<{ id: string; nombre: string; activa: boolean }>>;
}

/**
 * Consulta de usuarios para otros módulos (002, T099): Recepción muestra el nombre de usuario de
 * quien marcó un ingreso como revisado, y su tabla solo guarda el id. Solo lectura.
 */
export interface ConsultaUsuarios {
  /** Nombre de usuario por id; un id inexistente o que no es un uuid no aparece en el resultado. */
  nombresDeUsuario(ids: string[]): Promise<Map<string, string>>;
  /**
   * Cuántos usuarios activos que pueden recibir derivaciones tiene cada área (003). Solo
   * cantidades; un área sin ninguno no aparece.
   */
  activosPorArea(areaIds?: string[]): Promise<Map<string, number>>;
}

/** contracts/api-publica-modulos.md › CondicionesTipoTramite (lo usará Recepción, FR-024). */
export interface CondicionesTipoTramitePublicas {
  id: string;
  tipoTramiteId: string;
  numeroVersion: number;
  requisitos: string[];
  costo: string;
  plazoDiasHabiles: number;
  areaDestinoId: string;
  vigenteDesde: Date;
  vigenteHasta: Date | null;
}

/** contracts/api-publica-modulos.md › TipoTramiteOfrecible (FR-025). */
export interface TipoTramiteOfrecible {
  id: string;
  nombre: string;
  condiciones: CondicionesTipoTramitePublicas;
}

/** Catálogo para otros módulos (T125): lo usará Recepción. */
export interface ConsultaCatalogo {
  tiposOfrecibles(): Promise<TipoTramiteOfrecible[]>;
  condicionesVigentesEn(
    tipoTramiteId: string,
    fecha: Date,
  ): Promise<CondicionesTipoTramitePublicas | null>;
  /**
   * La condición vigente del tipo SOLO si es ofrecible en este momento (tipo ACTIVO y área
   * destino ACTIVA), con el nombre del tipo. Lee SIN caché y bloquea el tipo y el área con
   * FOR SHARE dentro de la transacción en curso (002; contracts/api-publica-modulos.md).
   */
  condicionOfrecible(
    tipoTramiteId: string,
  ): Promise<(CondicionesTipoTramitePublicas & { nombreTipo: string }) | null>;
}

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function aCondicionesPublicas(c: CondicionesTipoTramite): CondicionesTipoTramitePublicas {
  return {
    id: c.id,
    tipoTramiteId: c.tipoTramiteId,
    numeroVersion: c.numeroVersion,
    requisitos: [...c.requisitos],
    costo: c.costo,
    plazoDiasHabiles: c.plazoDiasHabiles,
    areaDestinoId: c.areaDestinoId,
    vigenteDesde: c.vigenteDesde,
    vigenteHasta: c.vigenteHasta,
  };
}

export async function crearModuloAdministracion(deps: DependenciasAdministracion) {
  const usuarios = new PostgresUsuarioRepository(deps.pool);
  // Con caché, los repositorios del catálogo se decoran (patrón Decorator, ADR-006).
  const areasPg = new PostgresAreaRepository(deps.pool);
  const tiposPg = new PostgresTipoTramiteRepository(deps.pool);
  const areas = deps.cache
    ? new CachedAreasRepository(areasPg, deps.cache, deps.uow, deps.logger)
    : areasPg;
  const tipos = deps.cache
    ? new CachedCatalogoRepository(tiposPg, deps.cache, deps.uow, deps.logger)
    : tiposPg;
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
    cambiarEstado: new CambiarEstadoAreaUseCase({
      areas,
      historial,
      uow: deps.uow,
      derivacionesPendientes: deps.derivacionesPendientes,
    }),
  });
  // Catálogo de tipos de trámite (T124, US5).
  const consultarCatalogo = new ConsultarCatalogoUseCase(tipos);
  const dependenciasCatalogo = { tipos, areas, historial, uow: deps.uow, reloj: deps.reloj };
  const tiposController = new TiposTramiteController({
    consultar: consultarCatalogo,
    crear: new CrearTipoTramiteUseCase(dependenciasCatalogo),
    editar: new EditarTipoTramiteUseCase({ tipos, historial, uow: deps.uow }),
    cambiarCondiciones: new CambiarCondicionesUseCase(dependenciasCatalogo),
    cambiarEstado: new CambiarEstadoTipoTramiteUseCase(dependenciasCatalogo),
  });
  // Sin `requerirRol` (p. ej., el comando crear-admin-inicial) no hay rutas protegidas por rol.
  if (deps.requerirRol) {
    rutas.use(crearRutasAreas(areasController, deps.requerirRol));
    rutas.use(crearRutasUsuarios(usuariosController, deps.requerirRol));
    rutas.use(crearRutasTiposTramite(tiposController, deps.requerirRol));
  }

  const catalogo: ConsultaCatalogo = {
    async tiposOfrecibles() {
      return (await consultarCatalogo.ofrecibles()).map((t) => ({
        id: t.id,
        nombre: t.nombre,
        condiciones: aCondicionesPublicas(t.condicionVigente),
      }));
    },
    async condicionesVigentesEn(tipoTramiteId, fecha) {
      if (!FORMATO_UUID.test(tipoTramiteId)) return null;
      const c = await tipos.condicionesVigentesEn(tipoTramiteId, fecha);
      return c ? aCondicionesPublicas(c) : null;
    },
    async condicionOfrecible(tipoTramiteId) {
      if (!FORMATO_UUID.test(tipoTramiteId)) return null;
      // Directo al repositorio de PostgreSQL: nunca la caché (el estado debe ser el actual).
      const tipo = await tiposPg.condicionOfrecible(tipoTramiteId);
      return tipo
        ? { ...aCondicionesPublicas(tipo.condicionVigente), nombreTipo: tipo.nombre }
        : null;
    },
  };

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
    async listarActivas() {
      return (await areas.listarActivas()).map((a) => ({ id: a.id, nombre: a.nombre }));
    },
    async bloquearActivas(areaIds) {
      const encontradas: Array<{ id: string; nombre: string; activa: boolean }> = [];
      // Siempre en el mismo orden, para no cruzar bloqueos.
      for (const id of [...new Set(areaIds)].filter((x) => FORMATO_UUID.test(x)).sort()) {
        const a = await areasPg.obtener(id, { bloquear: true });
        if (a) encontradas.push({ id: a.id, nombre: a.nombre, activa: a.activa });
      }
      return encontradas;
    },
  };

  const consultaUsuarios: ConsultaUsuarios = {
    async nombresDeUsuario(ids) {
      const validos = [...new Set(ids)].filter((id) => FORMATO_UUID.test(id));
      if (validos.length === 0) return new Map();
      const { rows } = await clienteActual(deps.pool).query<{ id: string; nombre_usuario: string }>(
        'SELECT id, nombre_usuario FROM administracion.usuario WHERE id = ANY($1::uuid[])',
        [validos],
      );
      return new Map(rows.map((r) => [r.id, r.nombre_usuario]));
    },
    async activosPorArea(areaIds) {
      const { rows } = await clienteActual(deps.pool).query<{ area_id: string; total: number }>(
        `SELECT a.area_id, count(*)::int AS total
           FROM administracion.asignacion a
           JOIN administracion.usuario u ON u.id = a.usuario_id
          WHERE a.vigente_hasta IS NULL AND u.estado = 'ACTIVO'
            AND a.rol IN ('OPERADOR_MESA_PARTES', 'USUARIO_AREA', 'DIRECCION_GENERAL')
            AND ($1::uuid[] IS NULL OR a.area_id = ANY($1::uuid[]))
          GROUP BY a.area_id`,
        [areaIds ? areaIds.filter((id) => FORMATO_UUID.test(id)) : null],
      );
      return new Map(rows.map((r) => [r.area_id, r.total]));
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
    /** Catálogo para Recepción (T125; contracts/api-publica-modulos.md). */
    catalogo,
    /** Nombres de usuario por id, para Recepción (T099). */
    usuarios: consultaUsuarios,
    /** Comando de instalación `crear-admin-inicial` (T044). */
    crearAdministradorInicial: (cmd: CrearAdministradorInicialCommand) =>
      crearAdministradorInicial.ejecutar(cmd),
    /** Comando `sembrar-perf` (T127): usuarios para la prueba k6; exige PERF_SIEMBRA=1. */
    sembrarUsuariosPerf: (cantidad: {
      operadores: number;
      administradores: number;
      usuariosArea?: number;
      direccion?: number;
    }) =>
      new SembrarUsuariosPerfUseCase({
        usuarios,
        areas,
        historial,
        hash,
        politica,
        uow: deps.uow,
        reloj: deps.reloj,
        habilitada: deps.perfSiembra ?? false,
      }).ejecutar(cantidad),
  };
}

export type ModuloAdministracion = Awaited<ReturnType<typeof crearModuloAdministracion>>;
