/**
 * ListarRespuestasUseCase (T024; FR-006, FR-028): las respuestas de un expediente con el estado
 * de su aviso, para el personal con acceso a los datos del expediente (ADR-015; no se amplía). Una
 * denegación se registra como ACCESO_DENEGADO.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { AccesoDenegadoError, NoEncontradoError } from '../../../shared/errores.js';
import type { AccesoDeArea } from '../domain/acceso-de-area.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { DocumentoRespuesta } from '../domain/documento-respuesta.js';
import type { Notificador } from '../domain/notificador.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioRespuestas } from '../domain/respuesta.repository.js';
import type { Respuesta } from '../domain/respuesta.js';
import { avisoDe, type AvisoVista } from './estado-aviso.js';

export interface RespuestaListada {
  respuesta: Respuesta;
  documentos: DocumentoRespuesta[];
  aviso: AvisoVista;
  /** Nombre del usuario: solo para el personal, nunca para el administrado. */
  responsable: string;
}

export interface DependenciasListarRespuestas {
  repositorio: Pick<RepositorioRespuestas, 'deExpediente'>;
  acceso: AccesoDeArea;
  expedientes: ConsultaExpedientes;
  notificador: Pick<Notificador, 'estadosDe'>;
  /** Nombres de usuario por id (Administración); sin él, el responsable se muestra por su rol. */
  nombresDeUsuario?: (ids: string[]) => Promise<Map<string, string>>;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
}

export class ListarRespuestasUseCase {
  constructor(private readonly deps: DependenciasListarRespuestas) {}

  async ejecutar(expedienteId: string, usuario: { areaId: string }): Promise<RespuestaListada[]> {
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
    const respuestas = await this.deps.repositorio.deExpediente(expedienteId);
    const estados = await this.deps.notificador.estadosDe(expedienteId);
    const nombres = this.deps.nombresDeUsuario
      ? await this.deps.nombresDeUsuario([
          ...new Set(respuestas.map((r) => r.respuesta.responsableId)),
        ])
      : new Map<string, string>();
    return respuestas.map(({ respuesta, documentos }) => ({
      respuesta,
      documentos,
      aviso: avisoDe(respuesta.envioId, estados),
      responsable: nombres.get(respuesta.responsableId) ?? respuesta.responsableRol,
    }));
  }
}
