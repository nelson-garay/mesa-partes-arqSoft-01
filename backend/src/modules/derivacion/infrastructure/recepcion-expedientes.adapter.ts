/** Adaptador de Recepción para ConsultaExpedientes (T067, T097; research D1, D7 y D14). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ArchivoDescargado,
  ConsultaExpedientes,
  ExpedienteParaArea,
  ResumenParaBandeja,
} from '../domain/consulta-expedientes.port.js';
import type { ResumenExpediente } from '../domain/resumen-expediente.js';

export class RecepcionExpedientesAdapter implements ConsultaExpedientes {
  constructor(
    private readonly expedientes: ModuloRecepcion['expedientes'],
    private readonly documentos: ModuloRecepcion['documentos'],
  ) {}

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

  marcarArchivado(expedienteId: string, usuarioId: string, en: Date): Promise<void> {
    return this.expedientes.marcarArchivado(expedienteId, usuarioId, en);
  }

  resumenesPorIds(ids: string[]): Promise<Map<string, ResumenParaBandeja>> {
    return this.expedientes.resumenesPorIds(ids);
  }

  async detalleParaArea(
    expedienteId: string,
    contexto: { derivacionIds: string[] },
  ): Promise<ExpedienteParaArea | null> {
    const c = await this.expedientes.detalleParaPersonal(expedienteId, {
      origen: 'DERIVACION',
      derivacionIds: contexto.derivacionIds,
    });
    if (!c) return null;
    const a = c.administrado;
    return {
      id: c.id,
      codigo: c.codigo,
      canal: c.canal,
      recibidoEn: c.recibidoEn,
      fechaPresentacion: c.fechaPresentacion,
      condiciones:
        c.condiciones && c.condicionTipoTramiteId
          ? {
              condicionId: c.condicionTipoTramiteId,
              numeroVersion: c.condiciones.numeroVersion,
              nombreTipo: c.condiciones.nombreTipo,
              requisitos: c.condiciones.requisitos,
              costo: c.condiciones.costo,
              plazoDiasHabiles: c.condiciones.plazoDiasHabiles,
            }
          : null,
      claseDocumento: c.claseDocumento,
      asunto: c.asunto,
      sinVoucher: c.sinVoucher,
      administrado: {
        tipoDocumento: a.tipoDocumento,
        numeroDocumento: a.numeroDocumento,
        nombres: a.nombres,
        apellidos: a.apellidos,
        ...(a.correo ? { correo: a.correo } : {}),
        ...(a.telefono ? { telefono: a.telefono } : {}),
        ...(a.razonSocial ? { razonSocial: a.razonSocial } : {}),
        ...(a.ruc ? { ruc: a.ruc } : {}),
      },
      documentos: c.documentos.map((d) => ({ ...d })),
    };
  }

  documento(expedienteId: string, documentoId: string) {
    return this.documentos.obtener(expedienteId, documentoId);
  }

  descargarDocumento(e: {
    expedienteId: string;
    documentoId: string;
    derivacionIds: string[];
  }): Promise<ArchivoDescargado> {
    // Derivación ya decidió el acceso (ADR-015) en el caso de uso que llama.
    return this.documentos.descargarYaAutorizado({ ...e, origen: 'DERIVACION' });
  }
}
