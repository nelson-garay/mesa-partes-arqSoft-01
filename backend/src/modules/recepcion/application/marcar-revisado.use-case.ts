/**
 * MarcarRevisadoUseCase (T101; FR-026): el operador marca un ingreso VIRTUAL como revisado. No hay
 * rechazo ni devolución (FR-012): solo se guarda quién y cuándo, sin tocar lo presentado.
 */
import { NoEncontradoError, ReglaNegocioError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioExpedientes } from '../domain/expediente.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export class MarcarRevisadoUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerCompleto' | 'marcarRevisado'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
    },
  ) {}

  ejecutar(entrada: { id: string; usuarioId: string }): Promise<void> {
    return this.deps.uow.ejecutar(async () => {
      const c = await this.deps.expedientes.obtenerCompleto(entrada.id);
      if (!c) {
        throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
      }
      if (c.canal !== 'VIRTUAL') {
        throw new ReglaNegocioError(
          'Solo los ingresos virtuales se marcan como revisados.',
          'NO_ES_VIRTUAL',
        );
      }
      if (c.revisadoEn) return; // ya revisado: no cambia quién ni cuándo
      const en = this.deps.reloj.ahora();
      await this.deps.expedientes.marcarRevisado(c.id, entrada.usuarioId, en);
      await this.deps.historial.registrar({
        accion: 'INGRESO_REVISADO',
        entidad: { tipo: 'EXPEDIENTE', id: c.id, etiqueta: c.codigo },
        detalle: { revisadoEn: en.toISOString() },
      });
    });
  }
}
