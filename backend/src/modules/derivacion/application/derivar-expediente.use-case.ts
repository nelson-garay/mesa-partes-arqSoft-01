/**
 * DerivarExpedienteUseCase (T071, T119, T141; historias 1, 3 y 4). Una sola unidad de trabajo
 * (research D3): bloquea el expediente, valida, y
 * - en el ingreso, marca el ingreso como revisado (FR-032), crea la derivación y lo marca como
 *   derivado;
 * - desde un área, crea la derivación y cierra la propia como DERIVADA con una actualización
 *   condicional (FR-018, research D2). Mesa de Partes hace lo mismo con una devolución recibida y
 *   la cierra con cualquier finalidad (historia 4).
 * Incorpora el documento y registra los eventos. Si algo falla no queda nada, tampoco el enlace
 * del documento.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  AreaInactivaError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { ArchivosDerivacion } from '../domain/archivos.port.js';
import type { ConsultaAreas } from '../domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../domain/consulta-personal.port.js';
import { Derivacion } from '../domain/derivacion.js';
import type {
  DocumentoDerivacion,
  OperacionRegistrada,
  RepositorioDerivaciones,
} from '../domain/derivacion.repository.js';
import { sinPermisoDerivar, type PoliticaDerivacion } from '../domain/politica-derivacion.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type {
  DerivacionVista,
  DerivarExpedienteComando,
  ResultadoDerivar,
} from './derivar-expediente.command.js';
import { vistaDeDerivaciones } from './vista-derivacion.js';

export interface DependenciasDerivar {
  repositorio: RepositorioDerivaciones;
  expedientes: ConsultaExpedientes;
  areas: ConsultaAreas;
  personal: Pick<ConsultaPersonal, 'nombresDeUsuario'>;
  archivos: Pick<ArchivosDerivacion, 'confirmar' | 'descartar'>;
  historial: RegistroHistorial;
  politica: PoliticaDerivacion;
  /** Los valores vigentes de las reglas configurables, para dejarlos en el evento (D8). */
  configuracion: object;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class DerivarExpedienteUseCase {
  constructor(private readonly deps: DependenciasDerivar) {}

  async ejecutar(comando: DerivarExpedienteComando): Promise<ResultadoDerivar> {
    const enlazados: string[] = [];
    try {
      return await this.deps.uow.ejecutar(() => this.derivar(comando, enlazados));
    } catch (error) {
      for (const ruta of enlazados) await this.deps.archivos.descartar(ruta);
      if (error instanceof AccesoDenegadoError) await this.registrarDenegado(comando, error);
      throw error;
    }
  }

  private async derivar(
    c: DerivarExpedienteComando,
    enlazados: string[],
  ): Promise<ResultadoDerivar> {
    const { repositorio, expedientes, areas, historial, politica } = this.deps;
    await repositorio.bloquearExpediente(c.expedienteId);

    const previa = await repositorio.buscarOperacion(c.usuario.id, c.claveIdempotencia);
    if (previa) return this.repetida(previa, c);

    const expediente = await expedientes.obtener(c.expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    const idsDestino = c.destinos.map((d) => d.areaId);
    // Bajo el bloqueo: lo que otra persona hizo mientras se esperaba ya está visible (research D2).
    let desde: Derivacion | null = null;
    if (c.desdeDerivacionId) {
      desde = await repositorio.buscar(c.desdeDerivacionId);
      if (!desde || desde.expedienteId !== expediente.id) throw sinPermisoDerivar();
      politica.exigirDerivarDesdeArea(c.usuario, desde, idsDestino);
      const situacion = await repositorio.situacionDe(expediente.id);
      // RN-04 (005): un expediente archivado es de solo lectura; se comprueba bajo el bloqueo.
      politica.exigirNoArchivado(situacion);
      const cierraId = c.destinos.some((d) =>
        politica.cierraAlDerivar(desde!, d.finalidad, c.usuario.rol),
      )
        ? desde.id
        : null;
      for (const destino of c.destinos) {
        politica.exigirAtencionUnica(situacion, cierraId, destino.finalidad);
      }
    } else {
      politica.exigirDerivarIngreso(c.usuario, expediente, idsDestino);
      // Un ingreso archivado por Mesa de Partes antes de derivarse ya no se deriva.
      politica.exigirNoArchivado(await repositorio.situacionDe(expediente.id));
    }

    const encontradas = await areas.bloquearActivas(idsDestino);
    for (const id of idsDestino) {
      const area = encontradas.find((a) => a.id === id);
      if (!area) throw new DatosInvalidosError('areaId', 'El área de destino no existe.');
      if (!area.activa) throw new AreaInactivaError();
    }

    // La revisión y la marca de derivado son del ingreso (FR-032, research D1).
    if (!desde) await expedientes.marcarRevisadoSiFalta(c.expedienteId, c.usuario.id);

    const ahora = this.deps.reloj.ahora();
    const operacion = {
      id: uuidv7(),
      tipo: 'DERIVACION' as const,
      usuarioId: c.usuario.id,
      claveIdempotencia: c.claveIdempotencia,
      creadaEn: ahora,
    };
    const derivaciones = c.destinos.map((destino) =>
      Derivacion.crear({
        id: uuidv7(),
        operacionId: operacion.id,
        expedienteId: expediente.id,
        expedienteCodigo: expediente.codigo,
        responsable: c.usuario,
        areaDestinoId: destino.areaId,
        areaSugeridaId: desde ? null : expediente.areaDestinoId,
        derivaDesdeId: desde?.id ?? null,
        indicaciones: destino.indicaciones,
        finalidad: destino.finalidad,
        creadaEn: ahora,
      }),
    );
    await repositorio.crearOperacion(operacion);
    for (const d of derivaciones) await repositorio.insertar(d);
    const cerrada = desde ? await this.cerrarLaPropia(c, desde, derivaciones, ahora) : null;
    if (!desde) await expedientes.marcarDerivado(expediente.id, c.usuario.id, ahora);

    const entidad = {
      tipo: 'EXPEDIENTE' as const,
      id: expediente.id,
      etiqueta: expediente.codigo,
    };
    let documento: DocumentoDerivacion | null = null;
    if (c.documentoTemporalId) {
      const confirmado = await this.deps.archivos.confirmar(c.documentoTemporalId, c.usuario.id);
      enlazados.push(confirmado.ruta);
      documento = {
        id: uuidv7(),
        operacionId: operacion.id,
        ...confirmado,
        incorporadoEn: ahora,
        incorporadoPor: c.usuario.id,
      };
      await repositorio.insertarDocumento(documento);
      await historial.registrar({
        accion: 'DOCUMENTO_DERIVACION_INCORPORADO',
        entidad,
        detalle: {
          operacionId: operacion.id,
          documentoId: documento.id,
          huella: documento.sha256.toString('hex'),
        },
      });
    }
    for (const d of derivaciones) {
      await historial.registrar({
        accion: 'EXPEDIENTE_DERIVADO',
        entidad,
        detalle: {
          derivacionId: d.id,
          operacionId: operacion.id,
          areaOrigenId: d.areaOrigenId,
          areaDestinoId: d.areaDestinoId,
          finalidad: d.finalidad,
          areaSugeridaId: d.areaSugeridaId,
          ...(desde ? { cierraDerivacionId: cerrada?.id ?? null } : {}),
          politica: this.deps.configuracion,
        },
      });
    }
    return {
      operacionId: operacion.id,
      derivaciones: await this.vistas(derivaciones, documento),
      cerrada: cerrada ? (await this.vistas([cerrada], null))[0]! : null,
      repetida: false,
    };
  }

  /**
   * FR-018: derivar para atención lo recibido para atención cierra la derivación del área como
   * DERIVADA, apuntando a la nueva. Actualización condicional: si otra persona actuó antes, 409.
   */
  private async cerrarLaPropia(
    c: DerivarExpedienteComando,
    desde: Derivacion,
    derivaciones: Derivacion[],
    en: Date,
  ): Promise<Derivacion | null> {
    const { politica, repositorio } = this.deps;
    const nueva = derivaciones.find((d) =>
      politica.cierraAlDerivar(desde, d.finalidad, c.usuario.rol),
    );
    if (!nueva) return null;
    const cerrada = desde.cerrarPorDerivacion({
      areaId: c.usuario.areaId,
      usuarioId: c.usuario.id,
      derivacionNuevaId: nueva.id,
      en,
    });
    if (!(await repositorio.cambiarEstado(cerrada, 'RECIBIDA'))) {
      const ahora = await repositorio.buscar(desde.id);
      throw new DerivacionCambioEstadoError(ahora?.estado ?? desde.estado);
    }
    return cerrada;
  }

  private async repetida(
    previa: OperacionRegistrada,
    c: DerivarExpedienteComando,
  ): Promise<ResultadoDerivar> {
    if (previa.derivaciones.some((d) => d.expedienteId !== c.expedienteId)) {
      throw new DatosInvalidosError('Idempotency-Key', 'Esa clave ya se usó en otra operación.');
    }
    // La derivación que esta operación cerró, si cerró alguna (apunta a una de las creadas).
    const origenId = previa.derivaciones[0]?.derivaDesdeId;
    const origen = origenId ? await this.deps.repositorio.buscar(origenId) : null;
    const cerrada =
      origen?.estado === 'DERIVADA' &&
      previa.derivaciones.some((d) => d.id === origen.cerradaPorDerivacionId)
        ? (await this.vistas([origen], null))[0]!
        : null;
    return {
      operacionId: previa.operacion.id,
      derivaciones: await this.vistas(previa.derivaciones, previa.documento),
      cerrada,
      repetida: true,
    };
  }

  private vistas(
    derivaciones: Derivacion[],
    documento: DocumentoDerivacion | null,
  ): Promise<DerivacionVista[]> {
    return vistaDeDerivaciones(this.deps, derivaciones, documento);
  }

  /** En su propia transacción: debe quedar aunque la derivación se revierta (FR-015 de 001). */
  private async registrarDenegado(c: DerivarExpedienteComando, error: AccesoDenegadoError) {
    const expediente = await this.deps.expedientes.obtener(c.expedienteId);
    if (!expediente) return;
    await this.deps.uow.ejecutar(() =>
      this.deps.historial.registrar({
        accion: 'ACCESO_DENEGADO',
        entidad: { tipo: 'EXPEDIENTE', id: expediente.id, etiqueta: expediente.codigo },
        detalle: { motivo: error.codigo },
      }),
    );
  }
}
