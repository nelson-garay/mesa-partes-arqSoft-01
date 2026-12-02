/**
 * TiposTramiteController (T124): traduce HTTP a los casos de uso del catálogo y arma las
 * respuestas TipoTramite y Condiciones del contrato. Las modificaciones exigen If-Match y
 * devuelven el nuevo ETag (research D6). Un id que no es un uuid responde 404.
 */
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { UsuarioEnSesion } from '../../../shared/http/sesion.js';
import { fijarEtag, versionDeIfMatch } from '../../../shared/http/version.js';
import type { CambiarCondicionesUseCase } from '../application/cambiar-condiciones.use-case.js';
import type { CambiarEstadoTipoTramiteUseCase } from '../application/cambiar-estado-tipo-tramite.use-case.js';
import type { ConsultarCatalogoUseCase } from '../application/consultar-catalogo.use-case.js';
import type { CrearTipoTramiteUseCase } from '../application/crear-tipo-tramite.use-case.js';
import type { EditarTipoTramiteUseCase } from '../application/editar-tipo-tramite.use-case.js';
import type { CondicionesTipoTramite } from '../domain/condiciones-tipo-tramite.js';
import type { TipoTramite } from '../domain/tipo-tramite.js';
import {
  esquemaId,
  type esquemaCondiciones,
  type esquemaCrearTipo,
  type esquemaEstadoTipo,
  type esquemaFiltrosTipos,
  type esquemaNombreTipo,
  type esquemaVersiones,
} from './tipos-tramite.schema.js';

/** contracts/openapi.yaml › Condiciones */
export function aCondicionesJson(c: CondicionesTipoTramite) {
  return {
    id: c.id,
    numeroVersion: c.numeroVersion,
    requisitos: c.requisitos,
    costo: c.costo,
    gratuito: c.gratuito,
    plazoDiasHabiles: c.plazoDiasHabiles,
    areaDestino: { id: c.areaDestinoId, nombre: c.areaDestinoNombre },
    vigenteDesde: c.vigenteDesde.toISOString(),
    vigenteHasta: c.vigenteHasta?.toISOString() ?? null,
  };
}

/** contracts/openapi.yaml › TipoTramite */
export function aTipoTramiteJson(t: TipoTramite) {
  return {
    id: t.id,
    nombre: t.nombre,
    estado: t.estado,
    version: t.version,
    condicionVigente: aCondicionesJson(t.condicionVigente),
  };
}

function idDe(req: Request): string {
  const resultado = esquemaId.safeParse(req.params);
  if (!resultado.success) throw new NoEncontradoError('El tipo de trámite no existe.');
  return resultado.data.id;
}

function usuarioDe(req: Request): UsuarioEnSesion {
  if (!req.usuario) throw new Error('La ruta requiere el middleware de autenticación');
  return req.usuario;
}

export interface CasosDeUsoCatalogo {
  consultar: ConsultarCatalogoUseCase;
  crear: CrearTipoTramiteUseCase;
  editar: EditarTipoTramiteUseCase;
  cambiarCondiciones: CambiarCondicionesUseCase;
  cambiarEstado: CambiarEstadoTipoTramiteUseCase;
}

export class TiposTramiteController {
  constructor(private readonly casos: CasosDeUsoCatalogo) {}

  private responder(res: Response, tipo: TipoTramite, estado = 200): void {
    fijarEtag(res, tipo.version);
    res.status(estado).json(aTipoTramiteJson(tipo));
  }

  listar = async (_req: Request, res: Response): Promise<void> => {
    const { query } = res.locals.validado as { query: z.infer<typeof esquemaFiltrosTipos> };
    res.json((await this.casos.consultar.listar(query)).map(aTipoTramiteJson));
  };

  ofrecibles = async (_req: Request, res: Response): Promise<void> => {
    res.json((await this.casos.consultar.ofrecibles()).map(aTipoTramiteJson));
  };

  obtener = async (req: Request, res: Response): Promise<void> => {
    this.responder(res, await this.casos.consultar.obtener(idDe(req)));
  };

  versiones = async (req: Request, res: Response): Promise<void> => {
    const { query } = res.locals.validado as { query: z.infer<typeof esquemaVersiones> };
    const versiones = await this.casos.consultar.versiones(
      idDe(req),
      query.vigenteEn ? new Date(query.vigenteEn) : undefined,
    );
    res.json(versiones.map(aCondicionesJson));
  };

  crear = async (req: Request, res: Response): Promise<void> => {
    const cuerpo = req.body as z.infer<typeof esquemaCrearTipo>;
    const tipo = await this.casos.crear.ejecutar({ ...cuerpo, actorId: usuarioDe(req).id });
    res.location(`/api/v1/tipos-tramite/${tipo.id}`);
    this.responder(res, tipo, 201);
  };

  editar = async (req: Request, res: Response): Promise<void> => {
    const tipoId = idDe(req);
    const version = versionDeIfMatch(req);
    const { nombre } = req.body as z.infer<typeof esquemaNombreTipo>;
    this.responder(res, await this.casos.editar.ejecutar({ tipoId, version, nombre }));
  };

  cambiarCondiciones = async (req: Request, res: Response): Promise<void> => {
    const tipoId = idDe(req);
    const version = versionDeIfMatch(req);
    const cuerpo = req.body as z.infer<typeof esquemaCondiciones>;
    const tipo = await this.casos.cambiarCondiciones.ejecutar({
      ...cuerpo,
      actorId: usuarioDe(req).id,
      tipoId,
      version,
    });
    this.responder(res, tipo);
  };

  cambiarEstado = async (req: Request, res: Response): Promise<void> => {
    const tipoId = idDe(req);
    const version = versionDeIfMatch(req);
    const { estado } = req.body as z.infer<typeof esquemaEstadoTipo>;
    this.responder(res, await this.casos.cambiarEstado.ejecutar({ tipoId, version, estado }));
  };
}
