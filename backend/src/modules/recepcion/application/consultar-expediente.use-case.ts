/**
 * ConsultarExpedienteUseCase (T099; FR-026, FR-020): el detalle de un expediente para el personal,
 * con los datos del administrado, lo congelado, los documentos, los envíos y la revisión. Abrirlo
 * deja EXPEDIENTE_CONSULTADO; si no se puede registrar, no se muestra. Desde la 003 indica además si
 * el usuario puede descargar los documentos (FR-026 de la 003, research D6).
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { documentosDisponibles, type AccesoDocumentos } from '../domain/acceso-documentos.port.js';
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
  documentosDisponibles: boolean;
}

export class ConsultarExpedienteUseCase {
  constructor(
    private readonly deps: {
      expedientes: Pick<RepositorioExpedientes, 'obtenerCompleto'>;
      notificador: Pick<Notificador, 'enviosDe'>;
      usuarios: { nombresDeUsuario(ids: string[]): Promise<Map<string, string>> };
      accesoDocumentos: AccesoDocumentos;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  ejecutar(id: string, areaId?: string | null): Promise<DetalleExpediente> {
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
      const disponibles = await documentosDisponibles(this.deps.accesoDocumentos, c, areaId);
      return { expediente: c, revisadoPor, envios, documentosDisponibles: disponibles };
    });
  }

  /**
   * El detalle para el personal de un área (003, contracts/api-publica-modulos.md ›
   * `detalleParaPersonal`): sin la clave de consulta. Registra EXPEDIENTE_CONSULTADO con el
   * `origen` y las derivaciones que da quien llama, en su transacción. No decide el acceso: lo
   * decide Derivación (ADR-015).
   */
  paraPersonal(
    id: string,
    contexto: { origen: 'DERIVACION'; derivacionIds: string[] },
  ): Promise<ExpedienteParaPersonal | null> {
    return this.deps.uow.ejecutar(async () => {
      const c = await this.deps.expedientes.obtenerCompleto(id);
      if (!c) return null;
      await this.deps.historial.registrar({
        accion: 'EXPEDIENTE_CONSULTADO',
        entidad: { tipo: 'EXPEDIENTE', id: c.id, etiqueta: c.codigo },
        detalle: { canal: c.canal, ...contexto },
      });
      const resto: ExpedienteParaPersonal & { claveConsultaHash?: string } = { ...c };
      delete resto.claveConsultaHash;
      return resto;
    });
  }
}

/** Lo que ve el personal de un área: todo menos la huella de la clave de consulta. */
export type ExpedienteParaPersonal = Omit<ExpedienteCompleto, 'claveConsultaHash'>;
