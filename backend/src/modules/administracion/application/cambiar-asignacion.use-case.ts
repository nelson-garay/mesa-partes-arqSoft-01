/**
 * CambiarAsignacionUseCase (T095; FR-012, FR-013, FR-016, FR-019, H3-E3). En una transacción:
 * bloquea a los administradores vigentes (FOR UPDATE, research D6), exige la versión leída,
 * comprueba que el área exista y esté activa, cierra la asignación vigente y abre la nueva desde
 * ahora, y registra ASIGNACION_CAMBIADA con la anterior y la nueva. Los eventos ya registrados
 * conservan el rol y el área con que se hicieron (FR-013); las sesiones abiertas del usuario
 * usan la nueva asignación desde su siguiente petición.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import { Asignacion } from '../domain/asignacion.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';
import type { CambiarAsignacionCommand } from './cambiar-asignacion.command.js';
import { usuarioEnVersion } from './editar-usuario.use-case.js';

export interface DependenciasCambiarAsignacion {
  usuarios: RepositorioUsuarios;
  areas: RepositorioAreas;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

const resumen = (a: Asignacion) => ({ rol: a.rol, areaId: a.areaId, areaNombre: a.areaNombre });

export class CambiarAsignacionUseCase {
  constructor(private readonly d: DependenciasCambiarAsignacion) {}

  async ejecutar(cmd: CambiarAsignacionCommand): Promise<Usuario> {
    return this.d.uow.ejecutar(async () => {
      // Primero los administradores (siempre en el mismo orden), luego el usuario: sin interbloqueos.
      const administradoresActivos = await this.d.usuarios.contarAdministradoresActivos();
      const usuario = await usuarioEnVersion(this.d.usuarios, cmd.usuarioId, cmd.version);
      const area = await this.d.areas.obtener(cmd.areaId, { bloquear: true });
      const nueva = Asignacion.nueva({
        rol: cmd.rol,
        area,
        desde: this.d.reloj.ahora(),
        registradaPor: cmd.actorId,
      });
      const cambio = usuario.cambiarAsignacion(nueva, { administradoresActivos });

      // Sube la versión (el rol y el área son parte del registro que ve el administrador).
      await this.d.usuarios.actualizar(usuario);
      await this.d.usuarios.cambiarAsignacion(usuario.id, cambio);
      await this.d.historial.registrar({
        accion: 'ASIGNACION_CAMBIADA',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        detalle: {
          anterior: resumen(cambio.cerrada),
          nuevo: resumen(cambio.nueva),
          vigenteDesde: cambio.nueva.vigenteDesde.toISOString(),
        },
      });

      const actualizado = await this.d.usuarios.obtener(usuario.id);
      if (!actualizado) throw new Error('No se pudo leer el usuario actualizado');
      return actualizado;
    });
  }
}
