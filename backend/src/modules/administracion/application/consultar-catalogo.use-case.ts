/**
 * ConsultarCatalogoUseCase (T123; FR-020, FR-023, FR-025, SC-008): listado con filtros
 * (`estado`, `areaDestinoId` de la condición vigente), detalle, versiones de las condiciones
 * (o la vigente en una fecha) y tipos ofrecibles.
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { CondicionesTipoTramite } from '../domain/condiciones-tipo-tramite.js';
import type { TipoTramite } from '../domain/tipo-tramite.js';
import type {
  FiltrosTiposTramite,
  RepositorioTiposTramite,
} from '../domain/tipo-tramite.repository.js';

export class ConsultarCatalogoUseCase {
  constructor(private readonly tipos: RepositorioTiposTramite) {}

  listar(filtros: FiltrosTiposTramite): Promise<TipoTramite[]> {
    return this.tipos.listar(filtros);
  }

  async obtener(id: string): Promise<TipoTramite> {
    const tipo = await this.tipos.obtener(id);
    if (!tipo) throw new NoEncontradoError('El tipo de trámite no existe.');
    return tipo;
  }

  /** Todas las versiones o, con `vigenteEn`, solo la que regía en esa fecha (puede no haber). */
  async versiones(id: string, vigenteEn?: Date): Promise<CondicionesTipoTramite[]> {
    await this.obtener(id);
    if (!vigenteEn) return this.tipos.versiones(id);
    const version = await this.tipos.condicionesVigentesEn(id, vigenteEn);
    return version ? [version] : [];
  }

  ofrecibles(): Promise<TipoTramite[]> {
    return this.tipos.ofrecibles();
  }
}
