/**
 * ConsultarDerivacionUseCase (T100; FR-026): el registro de la actuación. La ven el área de origen
 * y la de destino, aunque ya esté cerrada; sin datos del administrado. Los datos del documento de
 * derivación solo van si el área todavía puede ver los documentos del expediente.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { AccesoDenegadoError } from '../../../shared/errores.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type { RepositorioDerivaciones } from '../domain/derivacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { accesoDelArea, denegar, entidadDe, type UsuarioEnSesion } from './acceso-area.js';
import { derivacionNoEncontrada } from './confirmar-recepcion.use-case.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export const areaNoParticipa = () =>
  new AccesoDenegadoError('Su área no participa en esta derivación.', 'AREA_NO_PARTICIPA');

export class ConsultarDerivacionUseCase {
  constructor(
    private readonly deps: {
      repositorio: Pick<
        RepositorioDerivaciones,
        'buscar' | 'vigentesDeArea' | 'documentoDeOperacion'
      >;
      areas: Pick<ConsultaAreas, 'obtener'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
    },
  ) {}

  async ejecutar(c: { derivacionId: string; usuario: UsuarioEnSesion }): Promise<DerivacionVista> {
    const { repositorio } = this.deps;
    const d = await repositorio.buscar(c.derivacionId);
    if (!d) throw derivacionNoEncontrada();
    const area = c.usuario.areaId;
    if (d.areaOrigenId !== area && d.areaDestinoId !== area) {
      await denegar(this.deps, entidadDe(d), areaNoParticipa(), { derivacionId: d.id });
    }
    const { acceso } = await accesoDelArea(repositorio, d.expedienteId, area);
    const documento = acceso.documentos
      ? await repositorio.documentoDeOperacion(d.operacionId)
      : null;
    const [vista] = await vistaDeDerivaciones(this.deps, [d], documento);
    return vista!;
  }
}
