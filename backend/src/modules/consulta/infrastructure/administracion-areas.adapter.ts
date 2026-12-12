/** Adaptador de Administración para NombresDeAreas de Consulta (T064): incluye áreas desactivadas. */
import type { ModuloAdministracion } from '../../administracion/index.js';
import type { NombresDeAreas } from '../domain/nombres-de-areas.port.js';

export class AdministracionAreasAdapter implements NombresDeAreas {
  constructor(private readonly areas: Pick<ModuloAdministracion['areas'], 'obtener'>) {}

  async nombres(ids: string[]): Promise<Map<string, string>> {
    const nombres = new Map<string, string>();
    for (const id of new Set(ids)) {
      const area = await this.areas.obtener(id);
      if (area) nombres.set(id, area.nombre);
    }
    return nombres;
  }
}
