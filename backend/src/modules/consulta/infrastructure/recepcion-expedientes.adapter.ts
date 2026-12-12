/** Adaptador de Recepción para ExpedientesPublicos de Consulta (T064; ADR-015). */
import type { ModuloRecepcion } from '../../recepcion/index.js';
import type {
  ExpedientePublico,
  ExpedientesPublicos,
} from '../domain/expedientes-publicos.port.js';

export class RecepcionExpedientesAdapter implements ExpedientesPublicos {
  constructor(
    private readonly expedientes: Pick<ModuloRecepcion['expedientes'], 'localizarPorCodigo'>,
  ) {}

  localizar(codigo: string): Promise<ExpedientePublico | null> {
    return this.expedientes.localizarPorCodigo(codigo);
  }
}
