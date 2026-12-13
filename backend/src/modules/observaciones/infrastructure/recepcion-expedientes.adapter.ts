/** Adaptador de Recepción para ConsultaExpedientes de Observaciones (ADR-015). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ConsultaExpedientes,
  ExpedienteParaObservar,
} from '../domain/consulta-expedientes.port.js';

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  constructor(
    private readonly expedientes: Pick<ModuloRecepcion['expedientes'], 'datosParaRespuesta'>,
  ) {}

  async obtener(expedienteId: string): Promise<ExpedienteParaObservar | null> {
    const e = await this.expedientes.datosParaRespuesta(expedienteId);
    return e
      ? {
          id: e.id,
          codigo: e.codigo,
          // El correo no sale de aquí: lo usa solo el adaptador del aviso.
          tieneCorreo: e.correo !== null,
        }
      : null;
  }
}
