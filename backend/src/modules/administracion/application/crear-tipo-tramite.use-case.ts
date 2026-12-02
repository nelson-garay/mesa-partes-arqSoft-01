/**
 * CrearTipoTramiteUseCase (T121; FR-021, FR-022, H5-E1, H5-E2). Registra un tipo activo con su
 * versión 1 de condiciones (cero o más requisitos, costo ≥ 0 —0 es gratuito—, plazo > 0 y un área
 * destino activa) y TIPO_TRAMITE_CREADO. Agregar un tipo no requiere cambiar código (SC-005).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import { validarCondiciones } from '../domain/condiciones-tipo-tramite.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { TipoTramite } from '../domain/tipo-tramite.js';
import type { RepositorioTiposTramite } from '../domain/tipo-tramite.repository.js';

export interface DependenciasCatalogo {
  tipos: RepositorioTiposTramite;
  areas: RepositorioAreas;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

/** Condiciones como las envía el administrador (contracts › CondicionesEntrada). */
export interface CondicionesEntrada {
  requisitos: string[];
  costo: string;
  plazoDiasHabiles: number;
  areaDestinoId: string;
}

export interface CrearTipoTramiteCommand extends CondicionesEntrada {
  /** Administrador que registra: queda en `condicion_tipo_tramite.registrada_por`. */
  actorId: string;
  nombre: string;
}

export class CrearTipoTramiteUseCase {
  constructor(private readonly d: DependenciasCatalogo) {}

  async ejecutar(cmd: CrearTipoTramiteCommand): Promise<TipoTramite> {
    const nombre = TipoTramite.validarNombre(cmd.nombre);
    return this.d.uow.ejecutar(async () => {
      // FOR SHARE: nadie desactiva el área destino mientras se registra (research D6).
      const area = await this.d.areas.obtener(cmd.areaDestinoId, { bloquear: true });
      const condiciones = validarCondiciones({ ...cmd, area });
      const tipo = await this.d.tipos.crear(
        TipoTramite.nuevo(nombre, condiciones, {
          desde: this.d.reloj.ahora(),
          registradaPor: cmd.actorId,
        }),
      );
      await this.d.historial.registrar({
        accion: 'TIPO_TRAMITE_CREADO',
        entidad: { tipo: 'TIPO_TRAMITE', id: tipo.id, etiqueta: tipo.nombre },
        detalle: {
          nuevo: {
            nombre: tipo.nombre,
            estado: tipo.estado,
            condiciones: tipo.condicionVigente.resumen(),
          },
        },
      });
      return tipo;
    });
  }
}
