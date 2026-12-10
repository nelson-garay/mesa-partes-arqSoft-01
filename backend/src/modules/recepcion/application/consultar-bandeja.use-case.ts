/** ConsultarBandejaUseCase (T099; FR-025): los ingresos que el personal debe revisar. */
import { DatosInvalidosError } from '../../../shared/errores.js';
import type { FiltrosBandeja, RepositorioExpedientes } from '../domain/expediente.repository.js';

export type ConsultaBandeja = Partial<FiltrosBandeja>;

export class ConsultarBandejaUseCase {
  constructor(
    private readonly deps: { expedientes: Pick<RepositorioExpedientes, 'buscarBandeja'> },
  ) {}

  async ejecutar(consulta: ConsultaBandeja) {
    if (consulta.desde && consulta.hasta && consulta.desde > consulta.hasta) {
      throw new DatosInvalidosError('desde', 'La fecha inicial no puede ser posterior a la final.');
    }
    const filtros: FiltrosBandeja = {
      canal: consulta.canal ?? 'VIRTUAL',
      revision: consulta.revision ?? 'PENDIENTE',
      pagina: consulta.pagina ?? 1,
      tamano: consulta.tamano ?? 20,
      ...(consulta.desde ? { desde: consulta.desde } : {}),
      ...(consulta.hasta ? { hasta: consulta.hasta } : {}),
      ...(consulta.tipoTramiteId ? { tipoTramiteId: consulta.tipoTramiteId } : {}),
      ...(consulta.codigo ? { codigo: consulta.codigo } : {}),
      ...(consulta.derivacion ? { derivacion: consulta.derivacion } : {}),
    };
    return this.deps.expedientes.buscarBandeja(filtros);
  }
}
