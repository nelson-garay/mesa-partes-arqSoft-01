/**
 * CambiarEstadoUsuarioUseCase (T096; FR-008, FR-009, FR-016, H3-E4, H3-E5). Activa o desactiva
 * con bloqueo optimista. Al desactivar: bloquea a los administradores vigentes (FOR UPDATE,
 * research D6), impide desactivarse a sí mismo o al último administrador activo, y cierra todas
 * las sesiones del usuario con USUARIO_DESACTIVADO, en la misma transacción que el evento.
 * Pedir el estado que ya tiene no cambia nada.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';
import type { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';
import type { CambiarEstadoUsuarioCommand } from './cambiar-estado-usuario.command.js';
import { usuarioEnVersion } from './editar-usuario.use-case.js';

export interface DependenciasCambiarEstadoUsuario {
  usuarios: RepositorioUsuarios;
  sesiones: RepositorioSesiones;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class CambiarEstadoUsuarioUseCase {
  constructor(private readonly d: DependenciasCambiarEstadoUsuario) {}

  async ejecutar(cmd: CambiarEstadoUsuarioCommand): Promise<Usuario> {
    return this.d.uow.ejecutar(async () => {
      const desactivar = cmd.estado === 'DESACTIVADO';
      // Primero los administradores (siempre en el mismo orden), luego el usuario: sin interbloqueos.
      const administradoresActivos = desactivar
        ? await this.d.usuarios.contarAdministradoresActivos()
        : 0;
      const usuario = await usuarioEnVersion(this.d.usuarios, cmd.usuarioId, cmd.version);
      if (usuario.estado === cmd.estado) return usuario;

      const cambiado = desactivar
        ? usuario.desactivar({ actorId: cmd.actorId, administradoresActivos })
        : usuario.activar();
      const guardado = await this.d.usuarios.actualizar(cambiado);
      const entidad = { tipo: 'USUARIO' as const, id: usuario.id, etiqueta: usuario.nombreUsuario };
      const detalle = { anterior: { estado: usuario.estado }, nuevo: { estado: guardado.estado } };

      if (desactivar) {
        const sesionesCerradas = await this.d.sesiones.cerrarTodasDelUsuario(
          usuario.id,
          'USUARIO_DESACTIVADO',
          this.d.reloj.ahora(),
        );
        await this.d.historial.registrar({
          accion: 'USUARIO_DESACTIVADO',
          entidad,
          detalle: { ...detalle, sesionesCerradas },
        });
      } else {
        await this.d.historial.registrar({ accion: 'USUARIO_ACTIVADO', entidad, detalle });
      }
      return guardado;
    });
  }
}
