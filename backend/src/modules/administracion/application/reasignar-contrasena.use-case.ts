/**
 * ReasignarContrasenaUseCase (T097; FR-005, FR-032, FR-033). El administrador asigna una
 * contraseña nueva (con la política de T053): queda como "asignada", el usuario debe cambiarla
 * en su siguiente ingreso y todas sus sesiones se cierran con CONTRASENA_REASIGNADA. Registra
 * CONTRASENA_REASIGNADA sin la contraseña ni el hash.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ConflictoVersionError, NoEncontradoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import type { PoliticaContrasena } from '../domain/politica-contrasena.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';
import type { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';
import { usuarioEnVersion } from './editar-usuario.use-case.js';
import type { ReasignarContrasenaCommand } from './reasignar-contrasena.command.js';

export interface DependenciasReasignarContrasena {
  usuarios: RepositorioUsuarios;
  sesiones: RepositorioSesiones;
  historial: RegistroHistorial;
  politica: PoliticaContrasena;
  hash: HashContrasena;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class ReasignarContrasenaUseCase {
  constructor(private readonly d: DependenciasReasignarContrasena) {}

  async ejecutar(cmd: ReasignarContrasenaCommand): Promise<Usuario> {
    // Lectura previa para validar y calcular el hash fuera de la transacción (Argon2id tarda).
    const previo = await this.d.usuarios.obtener(cmd.usuarioId);
    if (!previo) throw new NoEncontradoError('El usuario no existe.');
    if (previo.version !== cmd.version) throw new ConflictoVersionError();
    await this.d.politica.exigir(cmd.contrasenaNueva, { nombreUsuario: previo.nombreUsuario });
    const hash = await this.d.hash.calcular(cmd.contrasenaNueva);

    return this.d.uow.ejecutar(async () => {
      const usuario = await usuarioEnVersion(this.d.usuarios, cmd.usuarioId, cmd.version);
      const guardado = await this.d.usuarios.actualizar(usuario.reasignarContrasena(hash));
      const sesionesCerradas = await this.d.sesiones.cerrarTodasDelUsuario(
        usuario.id,
        'CONTRASENA_REASIGNADA',
        this.d.reloj.ahora(),
      );
      await this.d.historial.registrar({
        accion: 'CONTRASENA_REASIGNADA',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        // Ninguna clave del detalle puede mencionar contraseñas (evento.detalle, FR-005).
        detalle: { cambioObligatorioPendiente: true, sesionesCerradas },
      });
      return guardado;
    });
  }
}
