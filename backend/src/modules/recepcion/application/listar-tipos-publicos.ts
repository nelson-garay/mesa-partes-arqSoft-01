/** Catálogo público (T076; FR-001, FR-002, RF04): los tipos ofrecibles SIN datos internos. */
import type { ConsultaCatalogo } from '../../administracion/index.js';

export interface TipoTramitePublico {
  id: string;
  nombre: string;
  requisitos: string[];
  costo: string;
  gratuito: boolean;
  plazoDiasHabiles: number;
}

export const listarTiposPublicos =
  (catalogo: Pick<ConsultaCatalogo, 'tiposOfrecibles'>) =>
  async (): Promise<TipoTramitePublico[]> =>
    (await catalogo.tiposOfrecibles()).map((t) => ({
      id: t.id,
      nombre: t.nombre,
      requisitos: t.condiciones.requisitos,
      costo: t.condiciones.costo,
      gratuito: Number(t.condiciones.costo) === 0,
      plazoDiasHabiles: t.condiciones.plazoDiasHabiles,
    }));
