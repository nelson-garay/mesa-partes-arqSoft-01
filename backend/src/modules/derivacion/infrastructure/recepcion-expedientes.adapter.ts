/** Adaptador de Recepción para ConsultaExpedientes (T067; research D1 y D14). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ResumenExpediente } from '../domain/resumen-expediente.js';

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  constructor(private readonly expedientes: ModuloRecepcion['expedientes']) {}

  async obtener(expedienteId: string): Promise<ResumenExpediente | null> {
    const r = await this.expedientes.obtenerResumenPorId(expedienteId);
    return r
      ? {
          id: r.id,
          codigo: r.codigo,
          canal: r.canal,
          areaDestinoId: r.areaDestinoId,
          claseDocumento: r.claseDocumento,
          revisadoEn: r.revisadoEn,
          derivadoEn: r.derivadoEn,
        }
      : null;
  }

  marcarRevisadoSiFalta(expedienteId: string, usuarioId: string): Promise<boolean> {
    return this.expedientes.marcarRevisadoSiFalta(expedienteId, usuarioId);
  }

  marcarDerivado(expedienteId: string, usuarioId: string, en: Date): Promise<void> {
    return this.expedientes.marcarDerivado(expedienteId, usuarioId, en);
  }
}
