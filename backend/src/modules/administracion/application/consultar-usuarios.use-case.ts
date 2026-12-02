/**
 * ConsultarUsuariosUseCase (T098; FR-035, H3-E8, SC-008). Toda consulta de datos de usuarios
 * (listado, detalle y asignaciones) se registra en el historial, en la misma transacción que la
 * consulta, con el actor y los filtros o el id consultado; NUNCA con los datos devueltos
 * (Principio IV, Ley N.° 29733).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { NoEncontradoError } from '../../../shared/errores.js';
import type { AsignacionRegistrada } from '../domain/asignacion.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { Usuario } from '../domain/usuario.js';
import type {
  FiltrosUsuarios,
  PaginaUsuarios,
  RepositorioUsuarios,
} from '../domain/usuario.repository.js';

export interface DependenciasConsultarUsuarios {
  usuarios: RepositorioUsuarios;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
}

export class ConsultarUsuariosUseCase {
  constructor(private readonly d: DependenciasConsultarUsuarios) {}

  listar(filtros: FiltrosUsuarios): Promise<PaginaUsuarios> {
    return this.d.uow.ejecutar(async () => {
      const pagina = await this.d.usuarios.listar(filtros);
      const { pagina: numero, tamanoPagina, ...criterios } = filtros;
      await this.d.historial.registrar({
        accion: 'USUARIOS_CONSULTADOS',
        entidad: { tipo: 'USUARIO' },
        detalle: { filtros: sinVacios(criterios), pagina: numero, tamanoPagina },
      });
      return pagina;
    });
  }

  obtener(id: string): Promise<Usuario> {
    return this.d.uow.ejecutar(async () => {
      const usuario = await this.d.usuarios.obtener(id);
      if (!usuario) throw new NoEncontradoError('El usuario no existe.');
      await this.registrarConsulta(usuario, 'DETALLE');
      return usuario;
    });
  }

  asignaciones(id: string): Promise<AsignacionRegistrada[]> {
    return this.d.uow.ejecutar(async () => {
      const usuario = await this.d.usuarios.obtener(id);
      if (!usuario) throw new NoEncontradoError('El usuario no existe.');
      const historial = await this.d.usuarios.historialAsignaciones(id);
      await this.registrarConsulta(usuario, 'ASIGNACIONES');
      return historial;
    });
  }

  private registrarConsulta(usuario: Usuario, recurso: 'DETALLE' | 'ASIGNACIONES') {
    return this.d.historial.registrar({
      accion: 'USUARIO_CONSULTADO',
      entidad: { tipo: 'USUARIO', id: usuario.id, etiqueta: usuario.nombreUsuario },
      detalle: { recurso },
    });
  }
}

function sinVacios(objeto: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(objeto).filter(([, v]) => v !== undefined && v !== ''));
}
