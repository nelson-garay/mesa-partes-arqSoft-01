/**
 * Llamadas a /usuarios (contracts/openapi.yaml › Usuario, Asignacion). Solo para el
 * Administrador del sistema. Las modificaciones envían la versión leída en If-Match y devuelven
 * el nuevo ETag (bloqueo optimista, research D6).
 */
import { solicitar, type Respuesta } from './cliente';
import type { Rol } from './sesion';

export type EstadoUsuario = 'ACTIVO' | 'DESACTIVADO';

export const NOMBRES_DE_ESTADO: Record<EstadoUsuario, string> = {
  ACTIVO: 'Activo',
  DESACTIVADO: 'Desactivado',
};

export interface Usuario {
  id: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: Rol;
  area: { id: string; nombre: string };
  estado: EstadoUsuario;
  debeCambiarContrasena: boolean;
  bloqueadoHasta: string | null;
  version: number;
}

export interface Asignacion {
  rol: Rol;
  area: { id: string; nombre: string };
  vigenteDesde: string;
  vigenteHasta: string | null;
  /** Nombre de usuario de quien la registró, o null si fue el SISTEMA. */
  registradaPor: string | null;
}

export interface FiltrosUsuarios {
  estado?: EstadoUsuario;
  rol?: Rol;
  areaId?: string;
  q?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export interface PaginaUsuarios {
  elementos: Usuario[];
  total: number;
}

export interface NuevoUsuario {
  nombreUsuario: string;
  nombreCompleto: string;
  rol: Rol;
  areaId: string;
  contrasenaInicial: string;
}

function consulta(filtros: FiltrosUsuarios): string {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor !== undefined && valor !== '') parametros.set(clave, String(valor));
  }
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

export const apiUsuarios = {
  async listar(filtros: FiltrosUsuarios): Promise<PaginaUsuarios> {
    return (await solicitar<PaginaUsuarios>('GET', `/usuarios${consulta(filtros)}`)).datos;
  },
  obtener(id: string): Promise<Respuesta<Usuario>> {
    return solicitar<Usuario>('GET', `/usuarios/${id}`);
  },
  crear(datos: NuevoUsuario): Promise<Respuesta<Usuario>> {
    return solicitar<Usuario>('POST', '/usuarios', { cuerpo: datos });
  },
  editar(id: string, etag: string, datos: { nombreCompleto: string }): Promise<Respuesta<Usuario>> {
    return solicitar<Usuario>('PATCH', `/usuarios/${id}`, { cuerpo: datos, ifMatch: etag });
  },
  cambiarAsignacion(
    id: string,
    etag: string,
    datos: { rol: Rol; areaId: string },
  ): Promise<Respuesta<Usuario>> {
    return solicitar<Usuario>('PUT', `/usuarios/${id}/asignacion`, {
      cuerpo: datos,
      ifMatch: etag,
    });
  },
  cambiarEstado(id: string, etag: string, estado: EstadoUsuario): Promise<Respuesta<Usuario>> {
    return solicitar<Usuario>('PUT', `/usuarios/${id}/estado`, {
      cuerpo: { estado },
      ifMatch: etag,
    });
  },
  async reasignarContrasena(id: string, etag: string, contrasenaNueva: string): Promise<void> {
    await solicitar('PUT', `/usuarios/${id}/contrasena`, {
      cuerpo: { contrasenaNueva },
      ifMatch: etag,
    });
  },
  async asignaciones(id: string): Promise<Asignacion[]> {
    return (await solicitar<Asignacion[]>('GET', `/usuarios/${id}/asignaciones`)).datos;
  },
};
