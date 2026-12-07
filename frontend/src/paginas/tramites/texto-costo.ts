import type { TipoTramitePublico } from '../../api/publico';

export const textoCosto = (t: Pick<TipoTramitePublico, 'costo' | 'gratuito'>) =>
  t.gratuito ? 'Gratuito' : `S/ ${Number(t.costo).toFixed(2)}`;
