/**
 * RegistrarEventoUseCase (T033, FR-026 a FR-030).
 * - Rechaza un detalle con contraseñas o hashes (data-model.md › evento.detalle) y una corrección
 *   que referencia un evento inexistente (data-model.md › evento.evento_corregido_id).
 * - Anexa el evento en la transacción vigente (o abre una): si el evento falla, la operación
 *   del llamador también se revierte (FR-027).
 * - Tras confirmar, anexa la línea del ancla externa (research D3).
 */
import { ReglaNegocioError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Ancla } from '../domain/ancla.port.js';
import { validarNuevoEvento, type NuevoEvento } from '../domain/evento.js';
import type { RepositorioEventos } from '../domain/evento.repository.js';

export class RegistrarEventoUseCase {
  constructor(
    private readonly eventos: RepositorioEventos,
    private readonly ancla: Ancla,
    private readonly uow: UnidadDeTrabajo,
  ) {}

  async ejecutar(evento: NuevoEvento): Promise<{ id: string; secuencia: bigint }> {
    validarNuevoEvento(evento);
    // Se guarda y se encadena exactamente lo que se podrá volver a leer como JSON.
    const normalizado: NuevoEvento = {
      ...evento,
      detalle: JSON.parse(JSON.stringify(evento.detalle)) as Record<string, unknown>,
    };

    return this.uow.ejecutar(async () => {
      if (normalizado.eventoCorregidoId !== undefined) {
        const existe = await this.eventos.existe(normalizado.eventoCorregidoId);
        if (!existe) {
          throw new ReglaNegocioError(
            'El evento que se corrige no existe',
            'EVENTO_CORREGIDO_INEXISTENTE',
          );
        }
      }

      const registrado = await this.eventos.anexar(normalizado);
      this.uow.despuesDeConfirmar(() =>
        this.ancla.anexar({
          fechaHora: registrado.fechaHora,
          secuencia: registrado.secuencia,
          hash: registrado.hash,
        }),
      );
      return { id: registrado.id, secuencia: registrado.secuencia };
    });
  }
}
