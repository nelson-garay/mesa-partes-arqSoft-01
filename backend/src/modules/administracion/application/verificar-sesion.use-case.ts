/**
 * VerificarSesionUseCase (T061): implementa el puerto VerificadorSesion de src/shared/http.
 * En cada petición comprueba inactividad (FR-003), duración máxima (FR-034) y estado del
 * usuario (FR-008), y devuelve el rol y el área VIGENTES, no los del momento del inicio (caso
 * límite "cambio de rol con sesión abierta"). Si la sesión venció, la cierra con su motivo y
 * registra SESION_CERRADA con el actor SISTEMA.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import {
  hashDeToken,
  tokenBienFormado,
  usuarioAutenticado,
  type MotivoCierre,
  type SesionConUsuario,
  type UsuarioAutenticado,
} from '../domain/sesion.js';
import type { RepositorioSesiones } from '../domain/sesion.repository.js';

export interface DependenciasVerificarSesion {
  sesiones: RepositorioSesiones;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
  inactividadMinutos: number;
}

export class VerificarSesionUseCase {
  constructor(private readonly d: DependenciasVerificarSesion) {}

  async verificar(token: string): Promise<UsuarioAutenticado | null> {
    if (!tokenBienFormado(token)) return null;
    const encontrada = await this.d.sesiones.buscarPorTokenHash(hashDeToken(token));
    if (!encontrada) return null;

    const { sesion, usuario } = encontrada;
    const ahora = this.d.reloj.ahora();
    const estado = sesion.estado(ahora, this.d.inactividadMinutos);
    if (estado === 'CERRADA') return null;
    if (estado !== 'VIGENTE') {
      await this.cerrarPorElSistema(encontrada, estado, ahora);
      return null;
    }
    if (!usuario.activo) {
      await this.cerrarPorElSistema(encontrada, 'USUARIO_DESACTIVADO', ahora);
      return null;
    }

    if (sesion.debeActualizarActividad(ahora)) {
      await this.d.sesiones.tocar(sesion.id, ahora);
    }
    return usuarioAutenticado(usuario, sesion.id);
  }

  private async cerrarPorElSistema(
    { sesion, usuario }: SesionConUsuario,
    motivo: MotivoCierre,
    ahora: Date,
  ): Promise<void> {
    await this.d.uow.ejecutar(async () => {
      const cerrada = await this.d.sesiones.cerrar(sesion.id, motivo, ahora);
      if (!cerrada) return;
      await this.d.historial.registrar({
        actor: { tipo: 'SISTEMA' },
        accion: 'SESION_CERRADA',
        entidad: { tipo: 'SESION', id: sesion.id },
        detalle: { motivo, usuarioId: usuario.id, nombreUsuario: usuario.nombreUsuario },
      });
    });
  }
}
