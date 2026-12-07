/**
 * ConsultarExpedienteUseCase (T099; FR-026, FR-020): el detalle de un expediente para el personal,
 * con los datos del administrado, lo congelado, los documentos, los envíos y la revisión. Abrirlo
 * deja EXPEDIENTE_CONSULTADO; si no se puede registrar, no se muestra.
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type {
  ExpedienteCompleto,
  RepositorioExpedientes,
} from '../domain/expediente.repository.js';
import type { EnvioDeNotificacion, Notificador } from '../domain/notificador.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface DetalleExpediente {
  expediente: ExpedienteCompleto;
  revisadoPor: string | null;
  envios: EnvioDeNotificacion[];
}

export class ConsultarExpedienteUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerCompleto'>;
      notificador: Pick<Notificador, 'enviosDe'>;
      usuarios: { nombresDeUsuario(ids: string[]): Promise<Map<string, string>> };
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  ejecutar(id: string): Promise<DetalleExpediente> {
    return this.deps.uow.ejecutar(async () => {
      const c = await this.deps.expedientes.obtenerCompleto(id);
      if (!c) {
        throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
      }
      await this.deps.historial.registrar({
        accion: 'EXPEDIENTE_CONSULTADO',
        entidad: { tipo: 'EXPEDIENTE', id: c.id, etiqueta: c.codigo },
        detalle: { canal: c.canal },
      });
      const envios = await this.deps.notificador.enviosDe({ tipo: 'EXPEDIENTE', id: c.id });
      const revisadoPor = c.revisadoPor
        ? ((await this.deps.usuarios.nombresDeUsuario([c.revisadoPor])).get(c.revisadoPor) ?? null)
        : null;
      return { expediente: c, revisadoPor, envios };
    });
  }
}
