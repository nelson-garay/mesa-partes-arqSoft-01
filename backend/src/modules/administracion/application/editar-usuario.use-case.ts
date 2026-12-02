/**
 * EditarUsuarioUseCase (T094; FR-009, research D6). Cambia el nombre completo con bloqueo
 * optimista y registra USUARIO_EDITADO con el valor anterior y el nuevo. Sin cambios, no guarda
 * ni registra nada.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ConflictoVersionError, NoEncontradoError } from '../../../shared/errores.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';
import type { EditarUsuarioCommand } from './editar-usuario.command.js';

export interface DependenciasEditarUsuario {
  usuarios: RepositorioUsuarios;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
}

/** Lee el usuario a modificar y exige la versión que vio el administrador (412 si cambió). */
export async function usuarioEnVersion(
  usuarios: RepositorioUsuarios,
  id: string,
  version: number,
): Promise<Usuario> {
  const usuario = await usuarios.obtener(id, { bloquear: true });
  if (!usuario) throw new NoEncontradoError('El usuario no existe.');
  if (usuario.version !== version) throw new ConflictoVersionError();
  return usuario;
}

export class EditarUsuarioUseCase {
  constructor(private readonly d: DependenciasEditarUsuario) {}

  async ejecutar(cmd: EditarUsuarioCommand): Promise<Usuario> {
    return this.d.uow.ejecutar(async () => {
      const usuario = await usuarioEnVersion(this.d.usuarios, cmd.usuarioId, cmd.version);
      const editado = usuario.editar({ nombreCompleto: cmd.nombreCompleto });
      if (editado.nombreCompleto === usuario.nombreCompleto) return usuario;

      const guardado = await this.d.usuarios.actualizar(editado);
      await this.d.historial.registrar({
        accion: 'USUARIO_EDITADO',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        detalle: {
          anterior: { nombreCompleto: usuario.nombreCompleto },
          nuevo: { nombreCompleto: guardado.nombreCompleto },
        },
      });
      return guardado;
    });
  }
}
