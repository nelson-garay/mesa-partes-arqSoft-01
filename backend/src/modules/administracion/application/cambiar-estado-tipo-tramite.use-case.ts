/**
 * CambiarEstadoTipoTramiteUseCase (T123; FR-021, FR-025, H5-E4). Activa o desactiva con bloqueo
 * optimista. Para activar, su área destino vigente debe estar activa (se lee con FOR SHARE: nadie
 * la desactiva mientras tanto). Registra TIPO_TRAMITE_ACTIVADO o TIPO_TRAMITE_DESACTIVADO.
 */
import type { EstadoTipoTramite, TipoTramite } from '../domain/tipo-tramite.js';
import type { DependenciasCatalogo } from './crear-tipo-tramite.use-case.js';
import { tipoEnVersion } from './editar-tipo-tramite.use-case.js';

export interface CambiarEstadoTipoTramiteCommand {
  tipoId: string;
  /** Versión leída por el administrador (If-Match). */
  version: number;
  estado: EstadoTipoTramite;
}

export class CambiarEstadoTipoTramiteUseCase {
  constructor(private readonly d: Omit<DependenciasCatalogo, 'reloj'>) {}

  async ejecutar(cmd: CambiarEstadoTipoTramiteCommand): Promise<TipoTramite> {
    return this.d.uow.ejecutar(async () => {
      const tipo = await tipoEnVersion(this.d.tipos, cmd.tipoId, cmd.version);
      if (tipo.estado === cmd.estado) return tipo;

      const cambiado =
        cmd.estado === 'ACTIVO'
          ? tipo.activar(
              await this.d.areas.obtener(tipo.condicionVigente.areaDestinoId, { bloquear: true }),
            )
          : tipo.desactivar();
      const guardado = await this.d.tipos.actualizar(cambiado);
      await this.d.historial.registrar({
        accion: cmd.estado === 'ACTIVO' ? 'TIPO_TRAMITE_ACTIVADO' : 'TIPO_TRAMITE_DESACTIVADO',
        entidad: { tipo: 'TIPO_TRAMITE', id: tipo.id, etiqueta: tipo.nombre },
        detalle: { anterior: { estado: tipo.estado }, nuevo: { estado: guardado.estado } },
      });
      return guardado;
    });
  }
}
