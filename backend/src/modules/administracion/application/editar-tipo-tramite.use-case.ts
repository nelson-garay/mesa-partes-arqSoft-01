/**
 * EditarTipoTramiteUseCase (T121; FR-021). Cambia SOLO el nombre, con bloqueo optimista: no crea
 * una versión de condiciones. Registra TIPO_TRAMITE_EDITADO con el nombre anterior y el nuevo.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { ConflictoVersionError, NoEncontradoError } from '../../../shared/errores.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { TipoTramite } from '../domain/tipo-tramite.js';
import type { RepositorioTiposTramite } from '../domain/tipo-tramite.repository.js';

export interface EditarTipoTramiteCommand {
  tipoId: string;
  /** Versión leída por el administrador (If-Match). */
  version: number;
  nombre: string;
}

/** Lee el tipo con FOR UPDATE y exige la versión que vio el administrador (412 si cambió). */
export async function tipoEnVersion(
  tipos: RepositorioTiposTramite,
  id: string,
  version: number,
): Promise<TipoTramite> {
  const tipo = await tipos.obtener(id, { bloquear: true });
  if (!tipo) throw new NoEncontradoError('El tipo de trámite no existe.');
  if (tipo.version !== version) throw new ConflictoVersionError();
  return tipo;
}

export class EditarTipoTramiteUseCase {
  constructor(
    private readonly d: {
      tipos: RepositorioTiposTramite;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(cmd: EditarTipoTramiteCommand): Promise<TipoTramite> {
    return this.d.uow.ejecutar(async () => {
      const tipo = await tipoEnVersion(this.d.tipos, cmd.tipoId, cmd.version);
      const renombrado = tipo.renombrar(cmd.nombre);
      if (renombrado.nombre === tipo.nombre) return tipo;
      const guardado = await this.d.tipos.actualizar(renombrado);
      await this.d.historial.registrar({
        accion: 'TIPO_TRAMITE_EDITADO',
        entidad: { tipo: 'TIPO_TRAMITE', id: tipo.id, etiqueta: guardado.nombre },
        detalle: { anterior: { nombre: tipo.nombre }, nuevo: { nombre: guardado.nombre } },
      });
      return guardado;
    });
  }
}
