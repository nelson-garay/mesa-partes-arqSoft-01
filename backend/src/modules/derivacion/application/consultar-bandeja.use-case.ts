/**
 * ConsultarBandejaUseCase (T099; FR-009, FR-010, FR-015, research D7 y D8). Las derivaciones del
 * área del usuario, de la más antigua a la más reciente. Lo del expediente se pide a Recepción en
 * un solo lote por página; el nombre del administrado solo va en las derivaciones vigentes.
 */
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type {
  FiltrosBandejaArea,
  RepositorioDerivaciones,
} from '../domain/derivacion.repository.js';
import { esVigente } from '../domain/estado-derivacion.js';
import type { UsuarioEnSesion } from './acceso-area.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export type FiltrosBandeja = Omit<
  FiltrosBandejaArea,
  'areaId' | 'conocimientoConfirma' | 'incluirDevolucionesRecibidas'
>;

export type ItemBandejaArea = DerivacionVista & {
  tipoTramite: string | null;
  claseDocumento: string | null;
  administrado: string | null;
};

export class ConsultarBandejaUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioDerivaciones, 'bandeja'>;
      expedientes: Pick<ConsultaExpedientes, 'resumenesPorIds'>;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      configuracion: { conocimientoConfirma: boolean };
    },
  ) {}

  async ejecutar(c: {
    usuario: UsuarioEnSesion;
    filtros: FiltrosBandeja;
  }): Promise<{ elementos: ItemBandejaArea[]; total: number }> {
    const { elementos, total } = await this.deps.repositorio.bandeja({
      ...c.filtros,
      areaId: c.usuario.areaId,
      conocimientoConfirma: this.deps.configuracion.conocimientoConfirma,
      incluirDevolucionesRecibidas: c.usuario.rol === 'OPERADOR_MESA_PARTES',
    });
    if (elementos.length === 0) return { elementos: [], total };

    const resumenes = await this.deps.expedientes.resumenesPorIds([
      ...new Set(elementos.map((d) => d.expedienteId)),
    ]);
    // La lista no muestra el documento de derivación: se ve en el detalle.
    const vistas = await vistaDeDerivaciones(this.deps, elementos, null);
    return {
      total,
      elementos: vistas.map((d) => {
        const r = resumenes.get(d.expedienteId);
        return {
          ...d,
          tipoTramite: r?.tipoTramite ?? null,
          claseDocumento: r?.claseDocumento ?? null,
          // FR-009 y FR-026: sin derivación vigente, sin datos del administrado.
          administrado: esVigente(d.estado) ? (r?.administrado ?? null) : null,
        };
      }),
    };
  }
}
