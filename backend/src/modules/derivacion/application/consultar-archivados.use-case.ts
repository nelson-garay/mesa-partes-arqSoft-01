/**
 * ConsultarArchivadosUseCase (T092; FR-025, H4-E8). La vista de archivados: un área ve solo donde
 * participó (origen o destino de alguna derivación); Mesa de Partes ve todos. Del administrado solo
 * el nombre, pedido a Recepción por lote (como la bandeja de 003) y solo si se conserva el acceso a
 * datos (FR-026 de 003).
 */
import type { FiltrosArchivados } from '../domain/archivo-expediente.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { UsuarioEnSesion } from './acceso-area.js';

export type FiltrosArchivadosEntrada = Pick<
  FiltrosArchivados,
  'desde' | 'hasta' | 'codigo' | 'pagina' | 'tamano'
>;

export interface ItemArchivado {
  expedienteId: string;
  codigo: string;
  tipoTramite: string | null;
  administrado: string | null;
  archivadoEn: Date;
  area: string;
  archivadoPor: string;
}

export class ConsultarArchivadosUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<RepositorioDerivaciones, 'archivados'>;
      expedientes: Pick<ConsultaExpedientes, 'resumenesPorIds'>;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
    },
  ) {}

  async ejecutar(c: {
    usuario: UsuarioEnSesion;
    filtros: FiltrosArchivadosEntrada;
  }): Promise<{ elementos: ItemArchivado[]; total: number }> {
    const { elementos, total } = await this.deps.repositorio.archivados({
      ...c.filtros,
      areaId: c.usuario.areaId,
      todos: c.usuario.rol === 'OPERADOR_MESA_PARTES',
    });
    if (elementos.length === 0) return { elementos: [], total };

    const conAcceso = elementos.filter((e) => e.conAcceso).map((e) => e.archivo.expedienteId);
    const resumenes = await this.deps.expedientes.resumenesPorIds([...new Set(conAcceso)]);
    const nombres = await this.deps.personal.nombresDeUsuario([
      ...new Set(elementos.map((e) => e.archivo.archivadoPor)),
    ]);
    const areas = new Map<string, string>();
    for (const id of new Set(elementos.map((e) => e.archivo.areaId))) {
      areas.set(id, (await this.deps.areas.obtener(id))?.nombre ?? '(área eliminada)');
    }
    return {
      total,
      elementos: elementos.map(({ archivo, conAcceso: acceso }) => {
        const r = acceso ? resumenes.get(archivo.expedienteId) : undefined;
        return {
          expedienteId: archivo.expedienteId,
          codigo: archivo.expedienteCodigo,
          tipoTramite: r?.tipoTramite ?? null,
          administrado: r?.administrado ?? null,
          archivadoEn: archivo.archivadoEn,
          area: areas.get(archivo.areaId)!,
          archivadoPor: nombres.get(archivo.archivadoPor) ?? '(usuario desconocido)',
        };
      }),
    };
  }
}
