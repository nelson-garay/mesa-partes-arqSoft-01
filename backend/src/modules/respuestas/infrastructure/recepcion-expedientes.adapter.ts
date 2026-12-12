/** Adaptador de Recepción para ConsultaExpedientes de Respuestas (T027; ADR-015). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ConsultaExpedientes,
  ExpedienteParaResponder,
} from '../domain/consulta-expedientes.port.js';

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  constructor(
    private readonly expedientes: Pick<ModuloRecepcion['expedientes'], 'datosParaRespuesta'>,
  ) {}

  async obtener(expedienteId: string): Promise<ExpedienteParaResponder | null> {
    const e = await this.expedientes.datosParaRespuesta(expedienteId);
    return e
      ? {
          id: e.id,
          codigo: e.codigo,
          // El correo no sale de aquí: lo usa solo el adaptador del aviso.
          tieneCorreo: e.correo !== null,
          conCosto: e.conCosto,
          sinVoucher: e.sinVoucher,
        }
      : null;
  }
}
