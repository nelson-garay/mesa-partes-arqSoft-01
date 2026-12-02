/**
 * CambiarContrasenaUseCase (T062; FR-032, FR-033). Verifica la contraseña actual, aplica la
 * política completa (incluida "distinta de la asignada"), guarda el nuevo hash, vacía la
 * asignada, quita el cambio pendiente y cierra las DEMÁS sesiones del usuario. Registra
 * CONTRASENA_CAMBIADA sin ninguna contraseña.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ContrasenaRechazadaError, NoEncontradoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import type { PoliticaContrasena } from '../domain/politica-contrasena.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';

export interface DependenciasCambiarContrasena {
  usuarios: RepositorioUsuarios;
  sesiones: RepositorioSesiones;
  historial: RegistroHistorial;
  hash: HashContrasena;
  politica: PoliticaContrasena;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export interface CambiarContrasenaCommand {
  usuarioId: string;
  /** La sesión desde la que se cambia: es la única que queda abierta. */
  sesionId: string;
  contrasenaActual: string;
  contrasenaNueva: string;
}

export class CambiarContrasenaUseCase {
  constructor(private readonly d: DependenciasCambiarContrasena) {}

  async ejecutar(cmd: CambiarContrasenaCommand): Promise<void> {
    const usuario = await this.d.usuarios.obtener(cmd.usuarioId);
    if (!usuario) throw new NoEncontradoError('El usuario no existe.');

    if (!(await this.d.hash.verificar(usuario.hashContrasena, cmd.contrasenaActual))) {
      throw new ContrasenaRechazadaError(['CONTRASENA_ACTUAL_INCORRECTA'], this.d.politica.minimo);
    }
    await this.d.politica.exigir(cmd.contrasenaNueva, {
      nombreUsuario: usuario.nombreUsuario,
      hashAsignada: usuario.hashContrasenaAsignada,
    });
    // Argon2id fuera de la transacción: tarda y no necesita bloqueos.
    const nuevoHash = await this.d.hash.calcular(cmd.contrasenaNueva);

    await this.d.uow.ejecutar(async () => {
      await this.d.usuarios.actualizar(
        usuario.con({
          hashContrasena: nuevoHash,
          hashContrasenaAsignada: null,
          debeCambiarContrasena: false,
        }),
      );
      const sesionesCerradas = await this.d.sesiones.cerrarTodasDelUsuario(
        usuario.id,
        'CONTRASENA_CAMBIADA',
        this.d.reloj.ahora(),
        cmd.sesionId,
      );
      await this.d.historial.registrar({
        accion: 'CONTRASENA_CAMBIADA',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        detalle: { eraObligatorio: usuario.debeCambiarContrasena, sesionesCerradas },
      });
    });
  }
}
