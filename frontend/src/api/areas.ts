/**
 * Llamadas a /areas (contracts/openapi.yaml › Area, ProblemaAreaEnUso). Listar y leer: cualquier
 * usuario autenticado; registrar, editar y activar o desactivar: el Administrador del sistema,
 * con la versión leída en If-Match (research D6).
 */
import { solicitar, type Respuesta } from './cliente';

export type EstadoArea = 'ACTIVA' | 'DESACTIVADA';

export const NOMBRES_DE_ESTADO_AREA: Record<EstadoArea, string> = {
  ACTIVA: 'Activa',
  DESACTIVADA: 'Desactivada',
};

export interface Area {
  id: string;
  nombre: string;
  estado: EstadoArea;
  version: number;
}

/** contracts/openapi.yaml › ProblemaAreaEnUso.detalle: solo cantidades, sin nombres (FR-020). */
export interface UsoArea {
  usuariosActivos: number;
  tiposTramiteActivos: number;
  /** Pendientes de recibir, o de atención recibidas (003, ADR-015). */
  derivacionesPendientes: number;
}

export const apiAreas = {
  async listar(estado?: EstadoArea): Promise<Area[]> {
    const consulta = estado ? `?estado=${estado}` : '';
    return (await solicitar<Area[]>('GET', `/areas${consulta}`)).datos;
  },
  obtener(id: string): Promise<Respuesta<Area>> {
    return solicitar<Area>('GET', `/areas/${id}`);
  },
  crear(nombre: string): Promise<Respuesta<Area>> {
    return solicitar<Area>('POST', '/areas', { cuerpo: { nombre } });
  },
  editar(id: string, etag: string, nombre: string): Promise<Respuesta<Area>> {
    return solicitar<Area>('PATCH', `/areas/${id}`, { cuerpo: { nombre }, ifMatch: etag });
  },
  cambiarEstado(id: string, etag: string, estado: EstadoArea): Promise<Respuesta<Area>> {
    return solicitar<Area>('PUT', `/areas/${id}/estado`, { cuerpo: { estado }, ifMatch: etag });
  },
};
