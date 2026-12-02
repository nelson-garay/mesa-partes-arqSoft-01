/**
 * CambiarCondicionesUseCase (T122; FR-023, FR-024, H5-E3). Con el tipo bloqueado y la versión
 * leída, valida las nuevas condiciones, cierra la vigente y abre la siguiente desde ahora, en una
 * sola transacción (la exclusión de la base impide que se superpongan). Registra
 * CONDICIONES_TIPO_TRAMITE_CAMBIADAS con la versión anterior y la nueva. Los expedientes ya
 * presentados guardan el id de su versión y no cambian (FR-024).
 */
import type { TipoTramite } from '../domain/tipo-tramite.js';
import { validarCondiciones } from '../domain/condiciones-tipo-tramite.js';
import type { CondicionesEntrada, DependenciasCatalogo } from './crear-tipo-tramite.use-case.js';
import { tipoEnVersion } from './editar-tipo-tramite.use-case.js';

export interface CambiarCondicionesCommand extends CondicionesEntrada {
  actorId: string;
  tipoId: string;
  /** Versión leída por el administrador (If-Match). */
  version: number;
}

export class CambiarCondicionesUseCase {
  constructor(private readonly d: DependenciasCatalogo) {}

  async ejecutar(cmd: CambiarCondicionesCommand): Promise<TipoTramite> {
    return this.d.uow.ejecutar(async () => {
      const tipo = await tipoEnVersion(this.d.tipos, cmd.tipoId, cmd.version);
      const area = await this.d.areas.obtener(cmd.areaDestinoId, { bloquear: true });
      const nuevas = validarCondiciones({ ...cmd, area });
      const cambio = tipo.cambiarCondiciones(nuevas, {
        desde: this.d.reloj.ahora(),
        registradaPor: cmd.actorId,
      });

      // Sube la versión del tipo: sus condiciones son parte del registro que ve el administrador.
      await this.d.tipos.actualizar(tipo);
      await this.d.tipos.registrarCondiciones(tipo.id, cambio);
      const n = cambio.nueva;
      await this.d.historial.registrar({
        accion: 'CONDICIONES_TIPO_TRAMITE_CAMBIADAS',
        entidad: { tipo: 'TIPO_TRAMITE', id: tipo.id, etiqueta: tipo.nombre },
        detalle: {
          anterior: cambio.cerrada.resumen(),
          nuevo: {
            numeroVersion: n.numeroVersion,
            requisitos: n.requisitos,
            costo: n.costo,
            plazoDiasHabiles: n.plazoDiasHabiles,
            areaDestinoId: n.areaDestinoId,
            areaDestinoNombre: n.areaDestinoNombre,
          },
          vigenteDesde: n.vigenteDesde.toISOString(),
        },
      });

      const actualizado = await this.d.tipos.obtener(tipo.id);
      if (!actualizado) throw new Error('No se pudo leer el tipo de trámite actualizado');
      return actualizado;
    });
  }
}
