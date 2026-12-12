/**
 * ConfirmarRecepcionUseCase (T098; FR-011, H2-E3 a H2-E5, research D2). En una unidad de trabajo:
 * bloquea el expediente, relee la derivación, la confirma y la guarda con una actualización
 * condicional. Si otra persona actuó antes, 409 con el estado actual y nada cambia.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  DerivacionCambioEstadoError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { Derivacion } from '../domain/derivacion.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import { exigirNoArchivado } from '../domain/politica-derivacion.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { denegar, entidadDe, type UsuarioEnSesion } from './acceso-area.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export const derivacionNoEncontrada = () =>
  new NoEncontradoError('No se encontró la derivación.', 'DERIVACION_NO_ENCONTRADA');

export class ConfirmarRecepcionUseCase {
  constructor(
    private readonly deps: {
      repositorio: RepositorioDerivaciones;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
    },
  ) {}

  async ejecutar(c: { derivacionId: string; usuario: UsuarioEnSesion }): Promise<DerivacionVista> {
    let leida: Derivacion | null = null;
    try {
      return await this.deps.uow.ejecutar(async () => {
        const { repositorio } = this.deps;
        leida = await repositorio.buscar(c.derivacionId);
        if (!leida) throw derivacionNoEncontrada();
        await repositorio.bloquearExpediente(leida.expedienteId);
        // Bajo el bloqueo: la de antes pudo cambiar mientras se esperaba.
        const actual = (await repositorio.buscar(c.derivacionId)) ?? leida;
        const recibida = actual.confirmarRecepcion({
          areaId: c.usuario.areaId,
          usuarioId: c.usuario.id,
          en: this.deps.reloj.ahora(),
        });
        // RN-04 (005): bajo el bloqueo, tras validar el área y el estado (no revela el archivo a otra área).
        exigirNoArchivado(await repositorio.situacionDe(recibida.expedienteId));
        if (!(await repositorio.cambiarEstado(recibida, 'PENDIENTE_RECEPCION'))) {
          const ahora = await repositorio.buscar(c.derivacionId);
          throw new DerivacionCambioEstadoError(ahora?.estado ?? actual.estado);
        }
        await this.deps.historial.registrar({
          accion: 'DERIVACION_RECIBIDA',
          entidad: entidadDe(recibida),
          detalle: { derivacionId: recibida.id, areaId: recibida.areaDestinoId },
        });
        const documento = await repositorio.documentoDeOperacion(recibida.operacionId);
        const [vista] = await vistaDeDerivaciones(this.deps, [recibida], documento);
        return vista!;
      });
    } catch (error) {
      const d = leida as Derivacion | null;
      if (error instanceof AccesoDenegadoError && d) {
        await denegar(this.deps, entidadDe(d), error, { derivacionId: d.id });
      }
      throw error;
    }
  }
}
