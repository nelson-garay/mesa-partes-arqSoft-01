/**
 * IniciarSesionUseCase (T059; FR-001, FR-004, FR-006, FR-007; research D1, D2).
 * - El mismo error para usuario inexistente, desactivado, bloqueado o contraseña incorrecta.
 * - Si el usuario no existe se verifica igual un hash de relleno, para no revelar por el tiempo
 *   de respuesta si existe.
 * - Durante el bloqueo no se verifica la contraseña. El primer intento posterior al vencimiento
 *   registra CUENTA_DESBLOQUEADA con la hora real en que venció.
 * - Cada intento queda registrado con el usuario intentado y su motivo. Los cambios del intento
 *   (conteo, bloqueo) y su evento se confirman juntos; el error se lanza después de confirmar.
 * - Si los parámetros de Argon2id cambiaron, el hash se recalcula en el inicio exitoso.
 * - Al Administrador del sistema se le entregan las alertas de integridad sin revisar (T083).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { NoAutenticadoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { HashContrasena } from '../domain/hash-contrasena.port.js';
import type { EstadoAcceso, PoliticaBloqueo } from '../domain/politica-bloqueo.js';
import type {
  ActorExplicito,
  AlertaIntegridadResumen,
  ConsultaAlertasIntegridad,
  RegistroHistorial,
} from '../domain/registro-historial.port.js';
import {
  generarToken,
  hashDeToken,
  usuarioAutenticado,
  type UsuarioAutenticado,
} from '../domain/sesion.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';
import type { Usuario } from '../domain/usuario.js';
import type { RepositorioUsuarios } from '../domain/usuario.repository.js';

export interface DependenciasIniciarSesion {
  usuarios: RepositorioUsuarios;
  sesiones: RepositorioSesiones;
  historial: RegistroHistorial;
  /** Alertas de integridad sin revisar, para los administradores (T083, FR-029). */
  alertas: ConsultaAlertasIntegridad;
  hash: HashContrasena;
  bloqueo: PoliticaBloqueo;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
  duracionMaximaHoras: number;
  /** Hash Argon2id de un valor aleatorio, calculado al arrancar (research D2). */
  hashDeRelleno: string;
}

export interface CredencialesCommand {
  nombreUsuario: string;
  contrasena: string;
}

export interface SesionIniciada {
  token: string;
  usuario: UsuarioAutenticado;
  expiraAbsoluta: Date;
  /** Solo para el Administrador del sistema (FR-029, H2-E6). */
  alertasIntegridad?: AlertaIntegridadResumen[];
}

/** FR-006: el mensaje no revela si el usuario existe, está desactivado o bloqueado. */
export const credencialesInvalidas = () =>
  new NoAutenticadoError('Usuario o contraseña incorrectos.', 'CREDENCIALES_INVALIDAS');

function actorDe(usuario: Usuario): ActorExplicito {
  return {
    tipo: 'USUARIO',
    id: usuario.id,
    nombreUsuario: usuario.nombreUsuario,
    rol: usuario.asignacion.rol,
    areaId: usuario.asignacion.areaId,
    areaNombre: usuario.asignacion.areaNombre,
  };
}

export class IniciarSesionUseCase {
  constructor(private readonly d: DependenciasIniciarSesion) {}

  async ejecutar(cmd: CredencialesCommand): Promise<SesionIniciada> {
    const resultado = await this.d.uow.ejecutar(() => this.intentar(cmd));
    if (!resultado) throw credencialesInvalidas();
    // FR-029: cada administrador ve, al iniciar sesión, las alertas que nadie revisó aún.
    if (resultado.usuario.rol === 'ADMINISTRADOR_SISTEMA') {
      resultado.alertasIntegridad = await this.d.alertas.pendientes();
    }
    return resultado;
  }

  private async intentar(cmd: CredencialesCommand): Promise<SesionIniciada | null> {
    const { usuarios, historial, hash, bloqueo, reloj } = this.d;
    const usuario = await usuarios.buscarPorNombreUsuario(cmd.nombreUsuario, { bloquear: true });

    if (!usuario) {
      await hash.verificar(this.d.hashDeRelleno, cmd.contrasena);
      await historial.registrar({
        actor: { tipo: 'ANONIMO', nombreUsuario: cmd.nombreUsuario.trim() },
        accion: 'INICIO_SESION_FALLIDO',
        entidad: { tipo: 'SESION' },
        detalle: { motivo: 'CREDENCIALES_INVALIDAS' },
      });
      return null;
    }

    const ahora = reloj.ahora();
    const actor = actorDe(usuario);
    const entidad = { tipo: 'USUARIO' as const, id: usuario.id, etiqueta: usuario.nombreUsuario };
    let acceso: EstadoAcceso = {
      intentosFallidos: usuario.intentosFallidos,
      bloqueadoHasta: usuario.bloqueadoHasta,
    };
    let accesoCambio = false;

    if (bloqueo.estaBloqueado(acceso, ahora)) {
      await historial.registrar({
        actor,
        accion: 'INICIO_SESION_FALLIDO',
        entidad,
        detalle: { motivo: 'CUENTA_BLOQUEADA' },
      });
      return null;
    }

    if (bloqueo.bloqueoVencido(acceso, ahora)) {
      await historial.registrar({
        actor,
        accion: 'CUENTA_DESBLOQUEADA',
        entidad,
        detalle: { bloqueadoHasta: acceso.bloqueadoHasta!.toISOString() },
      });
      acceso = bloqueo.alAcertar();
      accesoCambio = true;
    }

    // Se verifica también para un usuario desactivado: así el tiempo de respuesta no lo delata.
    const contrasenaCorrecta = await hash.verificar(usuario.hashContrasena, cmd.contrasena);

    if (!usuario.activo) {
      if (accesoCambio) await usuarios.guardarAcceso(usuario.id, acceso);
      await historial.registrar({
        actor,
        accion: 'INICIO_SESION_FALLIDO',
        entidad,
        detalle: { motivo: 'USUARIO_DESACTIVADO' },
      });
      return null;
    }

    if (!contrasenaCorrecta) {
      const fallo = bloqueo.alFallar(acceso, ahora);
      await usuarios.guardarAcceso(usuario.id, fallo.estado);
      await historial.registrar({
        actor,
        accion: 'INICIO_SESION_FALLIDO',
        entidad,
        detalle: { motivo: 'CREDENCIALES_INVALIDAS' },
      });
      if (fallo.seBloqueo) {
        await historial.registrar({
          actor,
          accion: 'CUENTA_BLOQUEADA',
          entidad,
          detalle: {
            bloqueadoHasta: fallo.estado.bloqueadoHasta!.toISOString(),
            intentos: bloqueo.intentos,
          },
        });
      }
      return null;
    }

    // Inicio exitoso.
    const nuevoHash = hash.necesitaRecalculo(usuario.hashContrasena)
      ? await hash.calcular(cmd.contrasena)
      : undefined;
    if (
      acceso.intentosFallidos !== 0 ||
      acceso.bloqueadoHasta !== null ||
      accesoCambio ||
      nuevoHash
    ) {
      await usuarios.guardarAcceso(usuario.id, {
        ...bloqueo.alAcertar(),
        ...(nuevoHash === undefined ? {} : { hashContrasena: nuevoHash }),
      });
    }

    const token = generarToken();
    const expiraAbsoluta = new Date(ahora.getTime() + this.d.duracionMaximaHoras * 3_600_000);
    const sesion = await this.d.sesiones.crear({
      tokenHash: hashDeToken(token),
      usuarioId: usuario.id,
      creadaEn: ahora,
      expiraAbsoluta,
    });
    await historial.registrar({
      actor,
      accion: 'INICIO_SESION_EXITOSO',
      entidad: { tipo: 'SESION', id: sesion.id },
      detalle: { expiraAbsoluta: expiraAbsoluta.toISOString() },
    });

    return { token, usuario: usuarioAutenticado(usuario, sesion.id), expiraAbsoluta };
  }
}
