/**
 * ListarObservacionesUseCase (FR-028 a FR-030): las observaciones de un expediente con el estado de su
 * aviso, para el personal de un área con derivación vigente (ADR-015). Una denegación se registra como
 * ACCESO_DENEGADO, sin revelar el contenido (FR-032). Los documentos de cada subsanación llegan en la
 * fase B.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { AccesoDenegadoError, NoEncontradoError } from '../../../shared/errores.js';
import type { AccesoDeArea } from '../domain/acceso-de-area.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { Notificador } from '../domain/notificador.port.js';
import type { Observacion } from '../domain/observacion.js';
import type { RepositorioObservaciones } from '../domain/observacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { avisoDe, type AvisoVista } from './estado-aviso.js';

export interface ObservacionListada {
  observacion: Observacion;
  /** Vigente = sin subsanación (ADR-024). */
  vigente: boolean;
  subsanacion: { id: string; recibidaEn: Date } | null;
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
    return lista.map(({ observacion, subsanacion }) => ({
      observacion,
      vigente: subsanacion === null,
      subsanacion,
      aviso: avisoDe(observacion.envioId, estados),
    }));
  }
}
