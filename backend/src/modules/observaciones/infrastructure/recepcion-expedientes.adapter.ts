/** Adaptador de Recepción para ConsultaExpedientes de Observaciones (ADR-015, ADR-026). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ConsultaExpedientes,
  DocumentoPresentado,
  ExpedienteParaObservar,
} from '../domain/consulta-expedientes.port.js';

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  constructor(
    private readonly expedientes: Pick<
      ModuloRecepcion['expedientes'],
      'datosParaRespuesta' | 'documentosPresentados' | 'identidadParaHistorial'
    >,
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

  async documentosPresentados(expedienteId: string): Promise<DocumentoPresentado[]> {
    const documentos = await this.expedientes.documentosPresentados(expedienteId);
    return documentos.map((d) => ({
      id: d.id,
      clase: d.clase,
      nombreOriginal: d.nombreOriginal,
      incorporadoEn: d.incorporadoEn,
    }));
  }

  identidadParaHistorial(expedienteId: string): Promise<string | null> {
    return this.expedientes.identidadParaHistorial(expedienteId);
  }
}
