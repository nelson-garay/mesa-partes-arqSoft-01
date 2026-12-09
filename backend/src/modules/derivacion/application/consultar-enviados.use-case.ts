/**
 * ConsultarEnviadosUseCase (T122; FR-031, H3-E8). Lo que derivó el área del usuario, de la más
 * reciente a la más antigua, con el estado ACTUAL de cada derivación: pendiente, recibida (con
 * quién y cuándo), devuelta (con el motivo) o derivada. Sin datos del administrado ni documentos:
 * el tipo de trámite y la clase del documento vienen de Recepción en un solo lote por página.
 */
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { FiltrosEnviados, RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { UsuarioEnSesion } from './acceso-area.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export type FiltrosEnviadosEntrada = Omit<FiltrosEnviados, 'areaId'>;

export type ItemEnviado = DerivacionVista & {
  tipoTramite: string | null;
  claseDocumento: string | null;
  /** Si fue devuelta, el motivo de la devolución. */
  motivoDevolucion: string | null;
};

export class ConsultarEnviadosUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioDerivaciones, 'enviados'>;
      expedientes: Pick<ConsultaExpedientes, 'resumenesPorIds'>;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
    },
  ) {}

  async ejecutar(c: {
    usuario: UsuarioEnSesion;
    filtros: FiltrosEnviadosEntrada;
  }): Promise<{ elementos: ItemEnviado[]; total: number }> {
    const { elementos, total } = await this.deps.repositorio.enviados({
      ...c.filtros,
      areaId: c.usuario.areaId,
    });
    if (elementos.length === 0) return { elementos: [], total };

    const resumenes = await this.deps.expedientes.resumenesPorIds([
      ...new Set(elementos.map((e) => e.derivacion.expedienteId)),
    ]);
    // El documento de derivación no se muestra aquí: para verlo rige FR-026.
    const vistas = await vistaDeDerivaciones(
      this.deps,
      elementos.map((e) => e.derivacion),
      null,
    );
    return {
      total,
      elementos: vistas.map((d, i) => {
        const r = resumenes.get(d.expedienteId);
        return {
          ...d,
          tipoTramite: r?.tipoTramite ?? null,
          claseDocumento: r?.claseDocumento ?? null,
          motivoDevolucion: elementos[i]!.motivoDevolucion,
        };
      }),
    };
  }
}
