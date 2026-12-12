/**
 * DevolverDerivacionUseCase (T140; FR-019 a FR-022, H4-E1 a H4-E4, research D2, D3 y D16). Una sola
 * unidad de trabajo: bloquea el expediente, relee la derivación, la devuelve en la entidad,
 * comprueba con `bloquearActivas` que el área de origen sigue activa, registra la operación,
 * inserta la derivación inversa y cierra la original como DEVUELTA con una actualización
 * condicional. Si algo falla (también el evento) no queda nada. No toca el expediente: devolver es
 * un acto interno entre áreas (Principio V).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  AreaInactivaError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import type {
  OperacionRegistrada,
  RepositorioDerivaciones,
} from '../domain/derivacion.repository.js';
import { exigirNoArchivado } from '../domain/politica-derivacion.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import { denegar, entidadDe, type UsuarioEnSesion } from './acceso-area.js';
import { derivacionNoEncontrada } from './confirmar-recepcion.use-case.js';
import type { DerivacionVista } from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export interface DevolverComando {
  derivacionId: string;
  usuario: UsuarioEnSesion;
  claveIdempotencia: string;
  motivo: string;
}

export interface ResultadoDevolver {
  operacionId: string;
  /** La derivación inversa, marcada como devolución. */
  derivaciones: DerivacionVista[];
  /** La original, ya DEVUELTA. */
  cerrada: DerivacionVista;
  /** true si es la respuesta a una Idempotency-Key ya usada. */
  repetida: boolean;
}

export class DevolverDerivacionUseCase {
  constructor(
    private readonly deps: {
      repositorio: RepositorioDerivaciones;
      areas: Pick<ConsultaAreas, 'obtener' | 'bloquearActivas'>;
      personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
      historial: RegistroHistorial;
      uow: UnidadDeTrabajo;
      reloj: Reloj;
    },
  ) {}

  async ejecutar(c: DevolverComando): Promise<ResultadoDevolver> {
    let leida: Awaited<ReturnType<RepositorioDerivaciones['buscar']>> = null;
    try {
      return await this.deps.uow.ejecutar(async () => {
        const { repositorio } = this.deps;
        leida = await repositorio.buscar(c.derivacionId);
        if (!leida) throw derivacionNoEncontrada();
        await repositorio.bloquearExpediente(leida.expedienteId);

        const previa = await repositorio.buscarOperacion(c.usuario.id, c.claveIdempotencia);
        if (previa) return this.repetida(previa, c);

        // Bajo el bloqueo: la de antes pudo cambiar mientras se esperaba.
        const actual = (await repositorio.buscar(c.derivacionId)) ?? leida;
        const ahora = this.deps.reloj.ahora();
        const { cerrada, devolucion } = actual.devolver({
          usuario: c.usuario,
          motivo: c.motivo,
          derivacionNuevaId: uuidv7(),
          operacionId: uuidv7(),
          en: ahora,
        });
        // RN-04 (005): bajo el bloqueo, tras validar quién devuelve y el estado.
        exigirNoArchivado(await repositorio.situacionDe(actual.expedienteId));
        // No se devuelve a un área desactivada; el bloqueo impide que se desactive mientras tanto.
        const [origen] = await this.deps.areas.bloquearActivas([devolucion.areaDestinoId]);
        if (!origen?.activa) throw new AreaInactivaError();

        await repositorio.crearOperacion({
          id: devolucion.operacionId,
          tipo: 'DEVOLUCION',
          usuarioId: c.usuario.id,
          claveIdempotencia: c.claveIdempotencia,
          creadaEn: ahora,
        });
        // La nueva primero: la original apunta a ella.
        await repositorio.insertar(devolucion);
        if (!(await repositorio.cambiarEstado(cerrada, actual.estado))) {
          const ya = await repositorio.buscar(c.derivacionId);
          throw new DerivacionCambioEstadoError(ya?.estado ?? actual.estado);
        }
        await this.deps.historial.registrar({
          accion: 'DERIVACION_DEVUELTA',
          entidad: entidadDe(cerrada),
          detalle: {
            derivacionId: cerrada.id,
            devolucionId: devolucion.id,
            motivo: devolucion.indicaciones,
          },
        });
        const [nueva, original] = await vistaDeDerivaciones(this.deps, [devolucion, cerrada], null);
        return {
          operacionId: devolucion.operacionId,
          derivaciones: [nueva!],
          cerrada: original!,
          repetida: false,
        };
      });
    } catch (error) {
      const d = leida as Awaited<ReturnType<RepositorioDerivaciones['buscar']>>;
      if (error instanceof AccesoDenegadoError && d) {
        await denegar(this.deps, entidadDe(d), error, { derivacionId: d.id });
      }
      throw error;
    }
  }

  private async repetida(
    previa: OperacionRegistrada,
    c: DevolverComando,
  ): Promise<ResultadoDevolver> {
    const devolucion = previa.derivaciones[0];
    if (previa.operacion.tipo !== 'DEVOLUCION' || devolucion?.devuelveId !== c.derivacionId) {
      throw new DatosInvalidosError('Idempotency-Key', 'Esa clave ya se usó en otra operación.');
    }
    const original = (await this.deps.repositorio.buscar(c.derivacionId))!;
    const [nueva, cerrada] = await vistaDeDerivaciones(this.deps, [devolucion, original], null);
    return {
      operacionId: previa.operacion.id,
      derivaciones: [nueva!],
      cerrada: cerrada!,
      repetida: true,
    };
  }
}
