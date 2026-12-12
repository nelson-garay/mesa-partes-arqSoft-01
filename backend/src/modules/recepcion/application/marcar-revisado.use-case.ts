/**
 * MarcarRevisadoUseCase (T101; FR-026): el operador marca un ingreso VIRTUAL como revisado. No hay
 * rechazo ni devolución (FR-012): solo se guarda quién y cuándo, sin tocar lo presentado.
 */
import {
  ExpedienteArchivadoError,
  NoEncontradoError,
  ReglaNegocioError,
} from '../../../shared/errores.js';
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
      if (!c) throw noEncontrado();
      // Un expediente archivado es de solo lectura (005, RN-04).
      if (c.archivadoEn) throw new ExpedienteArchivadoError();
      if (c.canal !== 'VIRTUAL') {
        throw new ReglaNegocioError(
          'Solo los ingresos virtuales se marcan como revisados.',
          'NO_ES_VIRTUAL',
        );
      }
      if (c.revisadoEn) return; // ya revisado: no cambia quién ni cuándo
      await this.marcar(c, entrada.usuarioId);
    });
  }

  /**
   * La revisión que hace falta al derivar (003, research D14): un ingreso presencial o ya revisado
   * no cambia y no es un error. Devuelve true si lo marcó.
   */
  siFalta(entrada: { id: string; usuarioId: string }): Promise<boolean> {
    return this.deps.uow.ejecutar(async () => {
      const c = await this.deps.expedientes.obtenerCompleto(entrada.id);
      if (!c) throw noEncontrado();
      if (c.archivadoEn) throw new ExpedienteArchivadoError();
      if (c.canal !== 'VIRTUAL' || c.revisadoEn) return false;
      await this.marcar(c, entrada.usuarioId, { origen: 'DERIVACION' });
      return true;
    });
  }

  private async marcar(
    c: { id: string; codigo: string },
    usuarioId: string,
    detalle: Record<string, unknown> = {},
  ): Promise<void> {
    const en = this.deps.reloj.ahora();
    await this.deps.expedientes.marcarRevisado(c.id, usuarioId, en);
    await this.deps.historial.registrar({
      accion: 'INGRESO_REVISADO',
      entidad: { tipo: 'EXPEDIENTE', id: c.id, etiqueta: c.codigo },
      detalle: { revisadoEn: en.toISOString(), ...detalle },
    });
  }
}

const noEncontrado = () =>
  new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
