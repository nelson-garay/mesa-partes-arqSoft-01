/**
 * CambiarEstadoAreaUseCase (T109; FR-019, FR-020, H4-E3, H4-E4). Activa o desactiva el área con
 * bloqueo optimista. Para desactivar, la bloquea con FOR UPDATE y cuenta su uso en la misma
 * transacción: quien la esté asignando (FOR SHARE) termina antes o espera, así que nunca queda un
 * usuario activo en un área desactivada (research D6). Si está en uso, responde con las
 * cantidades, sin nombres. Pedir el estado que ya tiene no cambia nada.
 *
 * 003 (T025): también cuenta, por el puerto hacia Derivación y con el área ya bloqueada, las
 * derivaciones que requieren acción (research D16; alcance [PENDIENTE] de validación).
 */
import type { Area, EstadoArea } from '../domain/area.js';
import type { DerivacionesPendientesDeArea } from '../domain/derivaciones-pendientes.port.js';
import type { DependenciasAreas } from './crear-area.use-case.js';
import { areaEnVersion } from './editar-area.use-case.js';

export interface CambiarEstadoAreaCommand {
  areaId: string;
  /** Versión leída por el administrador (If-Match). */
  version: number;
  estado: EstadoArea;
}

export class CambiarEstadoAreaUseCase {
  constructor(
    private readonly d: DependenciasAreas & {
      derivacionesPendientes: DerivacionesPendientesDeArea;
    },
  ) {}

  async ejecutar(cmd: CambiarEstadoAreaCommand): Promise<Area> {
    return this.d.uow.ejecutar(async () => {
      const area = await areaEnVersion(this.d.areas, cmd.areaId, cmd.version);
      if (area.estado === cmd.estado) return area;

      const cambiada =
        cmd.estado === 'DESACTIVADA'
          ? area.desactivar({
              ...(await this.d.areas.contarUso(area.id)),
              derivacionesPendientes: await this.d.derivacionesPendientes.contar(area.id),
            })
          : area.activar();
      const guardada = await this.d.areas.actualizar(cambiada);
      await this.d.historial.registrar({
        accion: cmd.estado === 'DESACTIVADA' ? 'AREA_DESACTIVADA' : 'AREA_ACTIVADA',
        entidad: { tipo: 'AREA', id: area.id, etiqueta: area.nombre },
        detalle: { anterior: { estado: area.estado }, nuevo: { estado: guardada.estado } },
      });
      return guardada;
    });
  }
}
