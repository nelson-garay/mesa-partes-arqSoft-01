/** Adaptadores de Administración: áreas y personal (T068; ADR-015, research D16). */
import type { ConsultaAreas, ConsultaUsuarios } from '../../administracion/index.js';
import type { ConsultaAreas as PuertoAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';

export class AdministracionAreasAdapter implements PuertoAreas {
  constructor(
    private readonly areas: Pick<ConsultaAreas, 'obtener' | 'listarActivas' | 'bloquearActivas'>,
  ) {}

  obtener(areaId: string) {
    return this.areas.obtener(areaId);
  }

  listarActivas() {
    return this.areas.listarActivas();
  }

  bloquearActivas(areaIds: string[]) {
    return this.areas.bloquearActivas(areaIds);
  }
}

export class AdministracionPersonalAdapter implements ConsultaPersonal {
  constructor(
    private readonly usuarios: Pick<ConsultaUsuarios, 'activosPorArea' | 'nombresDeUsuario'>,
  ) {}

  activosPorArea(areaIds?: string[]) {
    return this.usuarios.activosPorArea(areaIds);
  }

  nombresDeUsuario(ids: string[]) {
    return this.usuarios.nombresDeUsuario(ids);
  }
}
