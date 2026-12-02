/**
 * UsuariosController (T098): traduce HTTP a los casos de uso de la gestión de usuarios y arma las
 * respuestas Usuario y Asignacion del contrato. Las modificaciones exigen If-Match y devuelven el
 * nuevo ETag (research D6). Un id que no es un uuid responde 404, como uno inexistente.
 */
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { UsuarioEnSesion } from '../../../shared/http/sesion.js';
import { fijarEtag, versionDeIfMatch } from '../../../shared/http/version.js';
import type { CambiarAsignacionUseCase } from '../application/cambiar-asignacion.use-case.js';
import type { CambiarEstadoUsuarioUseCase } from '../application/cambiar-estado-usuario.use-case.js';
import type { ConsultarUsuariosUseCase } from '../application/consultar-usuarios.use-case.js';
import type { CrearUsuarioUseCase } from '../application/crear-usuario.use-case.js';
import type { EditarUsuarioUseCase } from '../application/editar-usuario.use-case.js';
import type { ReasignarContrasenaUseCase } from '../application/reasignar-contrasena.use-case.js';
import type { AsignacionRegistrada } from '../domain/asignacion.js';
import type { Usuario } from '../domain/usuario.js';
import {
  esquemaId,
  type esquemaAsignacion,
  type esquemaCrearUsuario,
  type esquemaEditarUsuario,
  type esquemaEstadoUsuario,
  type esquemaFiltrosUsuarios,
  type esquemaReasignarContrasena,
} from './usuarios.schema.js';

/** contracts/openapi.yaml › Usuario */
export function aUsuarioJson(u: Usuario) {
  return {
    id: u.id,
    nombreUsuario: u.nombreUsuario,
    nombreCompleto: u.nombreCompleto,
    rol: u.asignacion.rol,
    area: { id: u.asignacion.areaId, nombre: u.asignacion.areaNombre },
    estado: u.estado,
    debeCambiarContrasena: u.debeCambiarContrasena,
    bloqueadoHasta: u.bloqueadoHasta?.toISOString() ?? null,
    version: u.version,
  };
}

/** contracts/openapi.yaml › Asignacion (registradaPor: nombre de usuario, o null si fue SISTEMA). */
export function aAsignacionJson({
  asignacion: a,
  registradaPorNombreUsuario,
}: AsignacionRegistrada) {
  return {
    rol: a.rol,
    area: { id: a.areaId, nombre: a.areaNombre },
    vigenteDesde: a.vigenteDesde.toISOString(),
    vigenteHasta: a.vigenteHasta?.toISOString() ?? null,
    registradaPor: registradaPorNombreUsuario,
  };
}

function usuarioDe(req: Request): UsuarioEnSesion {
  if (!req.usuario) throw new Error('La ruta requiere el middleware de autenticación');
  return req.usuario;
}

function idDe(req: Request): string {
  const resultado = esquemaId.safeParse(req.params);
  if (!resultado.success) throw new NoEncontradoError('El usuario no existe.');
  return resultado.data.id;
}

export interface CasosDeUsoUsuarios {
  consultar: ConsultarUsuariosUseCase;
  crear: CrearUsuarioUseCase;
  editar: EditarUsuarioUseCase;
  cambiarAsignacion: CambiarAsignacionUseCase;
  cambiarEstado: CambiarEstadoUsuarioUseCase;
  reasignarContrasena: ReasignarContrasenaUseCase;
}

export class UsuariosController {
  constructor(private readonly casos: CasosDeUsoUsuarios) {}

  private responder(res: Response, usuario: Usuario, estado = 200): void {
    fijarEtag(res, usuario.version);
    res.status(estado).json(aUsuarioJson(usuario));
  }

  listar = async (_req: Request, res: Response): Promise<void> => {
    const { query } = res.locals.validado as { query: z.infer<typeof esquemaFiltrosUsuarios> };
    const pagina = await this.casos.consultar.listar(query);
    res.json({ elementos: pagina.elementos.map(aUsuarioJson), total: pagina.total });
  };

  crear = async (req: Request, res: Response): Promise<void> => {
    const cuerpo = req.body as z.infer<typeof esquemaCrearUsuario>;
    const usuario = await this.casos.crear.ejecutar({ ...cuerpo, actorId: usuarioDe(req).id });
    res.location(`/api/v1/usuarios/${usuario.id}`);
    this.responder(res, usuario, 201);
  };

  obtener = async (req: Request, res: Response): Promise<void> => {
    this.responder(res, await this.casos.consultar.obtener(idDe(req)));
  };

  asignaciones = async (req: Request, res: Response): Promise<void> => {
    const historial = await this.casos.consultar.asignaciones(idDe(req));
    res.json(historial.map(aAsignacionJson));
  };

  editar = async (req: Request, res: Response): Promise<void> => {
    const usuarioId = idDe(req);
    const version = versionDeIfMatch(req);
    const cuerpo = req.body as z.infer<typeof esquemaEditarUsuario>;
    this.responder(res, await this.casos.editar.ejecutar({ usuarioId, version, ...cuerpo }));
  };

  cambiarAsignacion = async (req: Request, res: Response): Promise<void> => {
    const usuarioId = idDe(req);
    const version = versionDeIfMatch(req);
    const cuerpo = req.body as z.infer<typeof esquemaAsignacion>;
    const usuario = await this.casos.cambiarAsignacion.ejecutar({
      actorId: usuarioDe(req).id,
      usuarioId,
      version,
      ...cuerpo,
    });
    this.responder(res, usuario);
  };

  cambiarEstado = async (req: Request, res: Response): Promise<void> => {
    const usuarioId = idDe(req);
    const version = versionDeIfMatch(req);
    const { estado } = req.body as z.infer<typeof esquemaEstadoUsuario>;
    const usuario = await this.casos.cambiarEstado.ejecutar({
      actorId: usuarioDe(req).id,
      usuarioId,
      version,
      estado,
    });
    this.responder(res, usuario);
  };

  reasignarContrasena = async (req: Request, res: Response): Promise<void> => {
    const usuarioId = idDe(req);
    const version = versionDeIfMatch(req);
    const { contrasenaNueva } = req.body as z.infer<typeof esquemaReasignarContrasena>;
    const usuario = await this.casos.reasignarContrasena.ejecutar({
      usuarioId,
      version,
      contrasenaNueva,
    });
    fijarEtag(res, usuario.version);
    res.status(204).end();
  };
}
