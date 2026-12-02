/**
 * CrearAdministradorInicialUseCase (T044, caso límite "primer acceso").
 * Crea el área inicial y el primer Administrador del sistema, con la contraseña validada por la
 * política completa de FR-033 y el cambio obligatorio en el primer ingreso (FR-032).
 * Registra AREA_CREADA y USUARIO_CREADO con el actor SISTEMA, en la misma transacción.
 * Falla si ya existe (o existió) un administrador: solo se usa en la instalación.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ReglaNegocioError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { Area } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import { Asignacion } from '../domain/asignacion.js';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import type { PoliticaContrasena } from '../domain/politica-contrasena.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';

export interface CrearAdministradorInicialCommand {
  nombreUsuario: string;
  nombreCompleto: string;
  nombreArea: string;
  contrasena: string;
}

export class CrearAdministradorInicialUseCase {
  constructor(
    private readonly usuarios: RepositorioUsuarios,
    private readonly areas: RepositorioAreas,
    private readonly historial: RegistroHistorial,
    private readonly politica: PoliticaContrasena,
    private readonly hash: HashContrasena,
    private readonly uow: UnidadDeTrabajo,
    private readonly reloj: Reloj,
  ) {}

  async ejecutar(
    cmd: CrearAdministradorInicialCommand,
  ): Promise<{ usuarioId: string; areaId: string }> {
    const nombreUsuario = Usuario.validarNombreUsuario(cmd.nombreUsuario);
    const nombreCompleto = Usuario.validarNombreCompleto(cmd.nombreCompleto);
    const nombreArea = Area.validarNombre(cmd.nombreArea);
    await this.politica.exigir(cmd.contrasena, { nombreUsuario });
    // El hash (Argon2id) se calcula fuera de la transacción: tarda y no necesita bloqueos.
    const hashContrasena = await this.hash.calcular(cmd.contrasena);

    return this.uow.ejecutar(async () => {
      if (await this.usuarios.existeAdministrador()) {
        throw new ReglaNegocioError(
          'Ya existe un Administrador del sistema; este comando solo se usa en la instalación.',
          'ADMINISTRADOR_YA_EXISTE',
        );
      }

      const area = await this.areas.crear(nombreArea);
      await this.historial.registrar({
        actor: { tipo: 'SISTEMA' },
        accion: 'AREA_CREADA',
        entidad: { tipo: 'AREA', id: area.id, etiqueta: area.nombre },
        detalle: { nuevo: { nombre: area.nombre, estado: area.estado } },
      });

      const usuario = await this.usuarios.crear(
        Usuario.nuevo({
          nombreUsuario,
          nombreCompleto,
          hashContrasena,
          asignacion: Asignacion.nueva({
            rol: 'ADMINISTRADOR_SISTEMA',
            area,
            desde: this.reloj.ahora(),
            registradaPor: null,
          }),
        }),
      );
      await this.historial.registrar({
        actor: { tipo: 'SISTEMA' },
        accion: 'USUARIO_CREADO',
        entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
        detalle: {
          nuevo: {
            nombreUsuario: usuario.nombreUsuario,
            nombreCompleto: usuario.nombreCompleto,
            rol: usuario.asignacion.rol,
            areaId: area.id,
            areaNombre: area.nombre,
            estado: usuario.estado,
            // Ninguna clave del detalle puede mencionar contraseñas (evento.detalle, FR-005).
            cambioObligatorioPendiente: usuario.debeCambiarContrasena,
          },
        },
      });

      return { usuarioId: usuario.id, areaId: area.id };
    });
  }
}
