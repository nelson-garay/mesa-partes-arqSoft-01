/**
 * PrepararObservacionUseCase (FR-001, FR-003, FR-004, FR-005): ¿puede este usuario observar el
 * expediente? Solo lee: no registra eventos ni toma el bloqueo. El frontend lo usa para mostrar o no
 * el botón «Observar».
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { CompuertaExpediente } from '../domain/compuerta-expediente.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { RepositorioObservaciones } from '../domain/observacion.repository.js';
import type { MotivoNoPuedeObservar, PoliticaObservacion } from '../domain/politica-observacion.js';

export interface PreparacionObservacion {
  puedeObservar: boolean;
  motivo: MotivoNoPuedeObservar | null;
}

export class PrepararObservacionUseCase {
  constructor(
    private readonly deps: {
      compuerta: Pick<CompuertaExpediente, 'consultar'>;
      expedientes: ConsultaExpedientes;
      repositorio: Pick<RepositorioObservaciones, 'vigenteDe'>;
      politica: PoliticaObservacion;
    },
  ) {}

  async ejecutar(
    expedienteId: string,
    usuario: { rol: string; areaId: string },
  ): Promise<PreparacionObservacion> {
    const expediente = await this.deps.expedientes.obtener(expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const estado = await this.deps.compuerta.consultar(expedienteId, usuario.areaId);
    const vigente = await this.deps.repositorio.vigenteDe(expedienteId);
    const motivo = this.deps.politica.motivoNoPuede(usuario, estado, {
      yaHayVigente: vigente !== null,
    });
    return { puedeObservar: motivo === null, motivo };
  }
}
