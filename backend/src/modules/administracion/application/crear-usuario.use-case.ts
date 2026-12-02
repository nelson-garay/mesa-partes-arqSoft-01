/**
 * CrearUsuarioUseCase (T093; FR-009, FR-010, FR-032, FR-033, H3-E1, H3-E2). Valida los datos,
 * aplica la política completa a la contraseña inicial, crea el usuario activo con su primera
 * asignación (área existente y activa) y el cambio de contraseña pendiente, y registra
 * USUARIO_CREADO sin la contraseña. El nombre repetido (aunque el otro esté desactivado) lo
 * rechaza la base de datos (`usuario.nombre_usuario_normalizado` UNIQUE).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import { Asignacion } from '../domain/asignacion.js';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import type { PoliticaContrasena } from '../domain/politica-contrasena.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';
import type { CrearUsuarioCommand } from './crear-usuario.command.js';

export interface DependenciasCrearUsuario {
  usuarios: RepositorioUsuarios;
  areas: RepositorioAreas;
  historial: RegistroHistorial;
  politica: PoliticaContrasena;
  hash: HashContrasena;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class CrearUsuarioUseCase {
  constructor(private readonly d: DependenciasCrearUsuario) {}

  async ejecutar(cmd: CrearUsuarioCommand): Promise<Usuario> {
    const nombreUsuario = Usuario.validarNombreUsuario(cmd.nombreUsuario);
    const nombreCompleto = Usuario.validarNombreCompleto(cmd.nombreCompleto);
    await this.d.politica.exigir(cmd.contrasenaInicial, { nombreUsuario });
    // Argon2id fuera de la transacción: tarda y no necesita bloqueos.
    const hashContrasena = await this.d.hash.calcular(cmd.contrasenaInicial);

    return this.d.uow.ejecutar(async () => {
      // FOR SHARE: nadie desactiva el área mientras se asigna (FR-019, research D6).
      const area = await this.d.areas.obtener(cmd.areaId, { bloquear: true });
      const asignacion = Asignacion.nueva({
        rol: cmd.rol,
        area,
        desde: this.d.reloj.ahora(),
        registradaPor: cmd.actorId,
      });
      const usuario = await this.d.usuarios.crear(
        Usuario.nuevo({ nombreUsuario, nombreCompleto, hashContrasena, asignacion }),
      );
      await this.d.historial.registrar({
        accion: 'USUARIO_CREADO',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        detalle: {
          nuevo: {
            nombreUsuario: usuario.nombreUsuario,
            nombreCompleto: usuario.nombreCompleto,
            rol: usuario.asignacion.rol,
            areaId: usuario.asignacion.areaId,
            areaNombre: usuario.asignacion.areaNombre,
            estado: usuario.estado,
            // Ninguna clave del detalle puede mencionar contraseñas (evento.detalle, FR-005).
            cambioObligatorioPendiente: usuario.debeCambiarContrasena,
          },
        },
      });
      return usuario;
    });
  }
}
