/**
 * AreasController: arma las respuestas Area del contrato. En US3 solo lista (lo usa el formulario
 * de usuarios para ofrecer las áreas activas, FR-019); T110 (US4) agrega crear, editar y cambiar
 * el estado.
 */
import type { Request, Response } from 'express';
import type { z } from 'zod';
import type { Area } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import type { esquemaFiltrosAreas } from './areas.schema.js';

/** contracts/openapi.yaml › Area */
export function aAreaJson(a: Area) {
  return { id: a.id, nombre: a.nombre, estado: a.estado, version: a.version };
}

export class AreasController {
  constructor(private readonly areas: Pick<RepositorioAreas, 'listar'>) {}

  listar = async (_req: Request, res: Response): Promise<void> => {
    const { query } = res.locals.validado as { query: z.infer<typeof esquemaFiltrosAreas> };
    const areas = await this.areas.listar(query.estado);
    res.json(areas.map(aAreaJson));
  };
}
