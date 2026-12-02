/**
 * Llamadas a /areas (contracts/openapi.yaml › Area). En US3 solo el listado, que usan el
 * formulario de usuarios (áreas activas, FR-019) y el filtro de la lista.
 */
import { solicitar } from './cliente';

export type EstadoArea = 'ACTIVA' | 'DESACTIVADA';

export interface Area {
  id: string;
  nombre: string;
  estado: EstadoArea;
  version: number;
}

export const apiAreas = {
  async listar(estado?: EstadoArea): Promise<Area[]> {
    const consulta = estado ? `?estado=${estado}` : '';
    return (await solicitar<Area[]>('GET', `/areas${consulta}`)).datos;
  },
};
