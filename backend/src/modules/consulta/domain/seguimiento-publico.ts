/**
 * El modelo de lectura pública (T053; data-model.md §5.4, FR-014, SC-007). Es la LISTA BLANCA: lo
 * que no está aquí no puede filtrarse. No hay nombres de personal, roles, motivos, indicaciones,
 * voucher, conformidad, documentos presentados, documento de identidad ni correo.
 */
import type { PasoPublico } from './recorrido-publico.js';
import type { RespuestaParaAdministrado } from './respuestas-publicas.port.js';
import type { EstadoPublico } from './textos-publicos.js';

export interface SeguimientoPublico {
  codigo: string;
  estado: EstadoPublico;
  estadoTexto: string;
  areaActual: string;
  tipoTramite: string | null;
  recibidoEn: Date;
  recorrido: PasoPublico[];
  respuestas: Array<
    Pick<RespuestaParaAdministrado, 'id' | 'texto' | 'documentos'> & { area: string; en: Date }
  >;
}
