/**
 * SolicitarVerificacionUseCase (T080; FR-029): el Administrador del sistema pide una verificación
 * a pedido. Se crea PENDIENTE (409 VERIFICACION_EN_CURSO si ya hay una pendiente o en curso) y se
 * encola en pg-boss; la respuesta es 202 y el resultado se consulta después.
 * Si no se puede encolar, la verificación termina en ERROR (con alerta y evento) para que no
 * quede pendiente para siempre ni bloquee las siguientes.
 */
import type { MotivoError, VerificacionIntegridad } from '../domain/verificacion-integridad.js';
import type { PlanificadorTareas } from '../domain/planificador-tareas.port.js';
import type { RepositorioVerificaciones } from '../domain/verificacion.repository.js';

export interface DependenciasSolicitarVerificacion {
  verificaciones: RepositorioVerificaciones;
  planificador: PlanificadorTareas;
  verificar: { finalizarConError(id: string, motivo: MotivoError): Promise<unknown> };
}

export class SolicitarVerificacionUseCase {
  constructor(private readonly d: DependenciasSolicitarVerificacion) {}

  async ejecutar(cmd: { usuarioId: string }): Promise<VerificacionIntegridad> {
    const verificacion = await this.d.verificaciones.crear({
      origen: 'MANUAL',
      solicitadaPor: cmd.usuarioId,
    });
    try {
      await this.d.planificador.encolarVerificacion(verificacion.id);
    } catch (error) {
      await this.d.verificar.finalizarConError(verificacion.id, 'NO_SE_PUDO_ENCOLAR');
      throw error;
    }
    return verificacion;
  }
}
