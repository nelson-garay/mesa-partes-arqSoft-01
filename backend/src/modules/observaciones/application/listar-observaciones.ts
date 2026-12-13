/**
 * ListarObservacionesUseCase (FR-028 a FR-030): las observaciones de un expediente con el estado de su
 * aviso, para el personal de un área con derivación vigente (ADR-015). Una denegación se registra como
 * ACCESO_DENEGADO, sin revelar el contenido (FR-032). Cada subsanación trae sus documentos con su
 * declaración (AGREGA o REEMPLAZA), la versión que reemplazan y su huella (FR-029).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { AccesoDenegadoError, NoEncontradoError } from '../../../shared/errores.js';
import type { AccesoDeArea } from '../domain/acceso-de-area.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { Notificador } from '../domain/notificador.port.js';
import type { Observacion } from '../domain/observacion.js';
import type {
  DocumentoSubsanacion,
  RepositorioObservaciones,
} from '../domain/observacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { avisoDe, type AvisoVista } from './estado-aviso.js';

/** Un documento de una subsanación, con el nombre de la versión que reemplaza (FR-029). */
export interface DocumentoListado extends DocumentoSubsanacion {
  reemplaza: { documentoId: string; origen: 'RECEPCION' | 'SUBSANACION'; nombre: string } | null;
}

export interface ObservacionListada {
  observacion: Observacion;
  /** Vigente = sin subsanación (ADR-024). */
  vigente: boolean;
  subsanacion: { id: string; recibidaEn: Date; documentos: DocumentoListado[] } | null;
  aviso: AvisoVista;
}

export interface DependenciasListarObservaciones {
  repositorio: Pick<RepositorioObservaciones, 'deExpediente'>;
  acceso: AccesoDeArea;
  expedientes: ConsultaExpedientes;
  notificador: Pick<Notificador, 'estadosDe'>;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
}

export class ListarObservacionesUseCase {
  constructor(private readonly deps: DependenciasListarObservaciones) {}

  async ejecutar(expedienteId: string, usuario: { areaId: string }): Promise<ObservacionListada[]> {
    const expediente = await this.deps.expedientes.obtener(expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const acceso = await this.deps.acceso.accesoDeArea(expedienteId, usuario.areaId);
    if (!acceso.datos) {
      const error = new AccesoDenegadoError(
        'Su área no tiene este expediente en trámite.',
        'SIN_DERIVACION_VIGENTE',
      );
      await this.deps.uow.ejecutar(() =>
        this.deps.historial.registrar({
          accion: 'ACCESO_DENEGADO',
          entidad: { tipo: 'EXPEDIENTE', id: expediente.id, etiqueta: expediente.codigo },
          detalle: { motivo: error.codigo },
        }),
      );
      throw error;
    }
    const lista = await this.deps.repositorio.deExpediente(expedienteId);
    const estados = await this.deps.notificador.estadosDe(expedienteId);
    // Nombres de todas las versiones, para decir qué reemplaza cada documento.
    const nombres = new Map<string, string>();
    if (lista.some((x) => x.subsanacion?.documentos.some((d) => d.reemplazaDocumentoId))) {
      for (const d of await this.deps.expedientes.documentosPresentados(expedienteId)) {
        nombres.set(d.id, d.nombreOriginal);
      }
      for (const x of lista) {
        for (const d of x.subsanacion?.documentos ?? []) nombres.set(d.id, d.nombreOriginal);
      }
    }
    return lista.map(({ observacion, subsanacion }) => ({
      observacion,
      vigente: subsanacion === null,
      subsanacion: subsanacion
        ? {
            id: subsanacion.id,
            recibidaEn: subsanacion.recibidaEn,
            documentos: subsanacion.documentos.map((d): DocumentoListado => ({
              ...d,
              reemplaza:
                d.reemplazaDocumentoId && d.reemplazaOrigen
                  ? {
                      documentoId: d.reemplazaDocumentoId,
                      origen: d.reemplazaOrigen,
                      nombre: nombres.get(d.reemplazaDocumentoId) ?? 'documento',
                    }
                  : null,
            })),
          }
        : null,
      aviso: avisoDe(observacion.envioId, estados),
    }));
  }
}
