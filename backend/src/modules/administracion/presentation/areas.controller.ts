/**
 * AreasController (T110): traduce HTTP a los casos de uso de las áreas y arma las respuestas Area
 * del contrato. Las modificaciones exigen If-Match y devuelven el nuevo ETag (research D6). Un id
 * que no es un uuid responde 404, como uno inexistente.
 */
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { NoEncontradoError } from '../../../shared/errores.js';
import { fijarEtag, versionDeIfMatch } from '../../../shared/http/version.js';
import type { CambiarEstadoAreaUseCase } from '../application/cambiar-estado-area.use-case.js';
import type { CrearAreaUseCase } from '../application/crear-area.use-case.js';
import type { EditarAreaUseCase } from '../application/editar-area.use-case.js';
import type { Area } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import {
  esquemaId,
  type esquemaEstadoArea,
  type esquemaFiltrosAreas,
  type esquemaNombreArea,
} from './areas.schema.js';

/** contracts/openapi.yaml › Area */
export function aAreaJson(a: Area) {
  return { id: a.id, nombre: a.nombre, estado: a.estado, version: a.version };
}

function idDe(req: Request): string {
  const resultado = esquemaId.safeParse(req.params);
  if (!resultado.success) throw new NoEncontradoError('El área no existe.');
  return resultado.data.id;
}

export interface CasosDeUsoAreas {
  areas: Pick<RepositorioAreas, 'listar' | 'obtener'>;
  crear: CrearAreaUseCase;
  editar: EditarAreaUseCase;
  cambiarEstado: CambiarEstadoAreaUseCase;
}

export class AreasController {
  constructor(private readonly casos: CasosDeUsoAreas) {}

  private responder(res: Response, area: Area, estado = 200): void {
    fijarEtag(res, area.version);
    res.status(estado).json(aAreaJson(area));
  }

  listar = async (_req: Request, res: Response): Promise<void> => {
    const { query } = res.locals.validado as { query: z.infer<typeof esquemaFiltrosAreas> };
    const areas = await this.casos.areas.listar(query.estado);
    res.json(areas.map(aAreaJson));
  };

  obtener = async (req: Request, res: Response): Promise<void> => {
    const area = await this.casos.areas.obtener(idDe(req));
    if (!area) throw new NoEncontradoError('El área no existe.');
    this.responder(res, area);
  };

  crear = async (req: Request, res: Response): Promise<void> => {
    const { nombre } = req.body as z.infer<typeof esquemaNombreArea>;
    const area = await this.casos.crear.ejecutar({ nombre });
    res.location(`/api/v1/areas/${area.id}`);
    this.responder(res, area, 201);
  };

  editar = async (req: Request, res: Response): Promise<void> => {
    const areaId = idDe(req);
    const version = versionDeIfMatch(req);
    const { nombre } = req.body as z.infer<typeof esquemaNombreArea>;
    this.responder(res, await this.casos.editar.ejecutar({ areaId, version, nombre }));
  };

  cambiarEstado = async (req: Request, res: Response): Promise<void> => {
    const areaId = idDe(req);
    const version = versionDeIfMatch(req);
    const { estado } = req.body as z.infer<typeof esquemaEstadoArea>;
    this.responder(res, await this.casos.cambiarEstado.ejecutar({ areaId, version, estado }));
  };
}
