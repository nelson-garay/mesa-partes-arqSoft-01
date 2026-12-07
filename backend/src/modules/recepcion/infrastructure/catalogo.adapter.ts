/** CatalogoAdapter (T055): puerto Catalogo → API pública de Administración (su index.ts). */
import type { ConsultaCatalogo } from '../../administracion/index.js';
import type { Catalogo, CondicionOfrecible } from '../domain/catalogo.port.js';

export class CatalogoAdapter implements Catalogo {
  constructor(private readonly catalogo: Pick<ConsultaCatalogo, 'condicionOfrecible'>) {}

  async condicionOfrecible(tipoTramiteId: string): Promise<CondicionOfrecible | null> {
    const c = await this.catalogo.condicionOfrecible(tipoTramiteId);
    return c
      ? {
          id: c.id,
          tipoTramiteId: c.tipoTramiteId,
          nombreTipo: c.nombreTipo,
          numeroVersion: c.numeroVersion,
          requisitos: c.requisitos,
          costo: c.costo,
          plazoDiasHabiles: c.plazoDiasHabiles,
          areaDestinoId: c.areaDestinoId,
        }
      : null;
  }
}
