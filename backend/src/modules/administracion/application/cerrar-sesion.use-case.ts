/**
 * CerrarSesionUseCase (T060, FR-002): cierra la sesión actual con el motivo CIERRE_USUARIO y
 * registra SESION_CERRADA. Después, ninguna operación interna es posible sin volver a ingresar.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';

export interface DependenciasCerrarSesion {
  sesiones: RepositorioSesiones;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class CerrarSesionUseCase {
  constructor(private readonly d: DependenciasCerrarSesion) {}

  async ejecutar(cmd: { sesionId: string }): Promise<void> {
    await this.d.uow.ejecutar(async () => {
      const cerrada = await this.d.sesiones.cerrar(
        cmd.sesionId,
        'CIERRE_USUARIO',
        this.d.reloj.ahora(),
      );
      if (!cerrada) return;
      await this.d.historial.registrar({
        accion: 'SESION_CERRADA',
        entidad: { tipo: 'SESION', id: cmd.sesionId },
        detalle: { motivo: 'CIERRE_USUARIO' },
      });
    });
  }
}
