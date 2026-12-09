/**
 * DerivarExpedienteUseCase (T071; historia 1). Una sola unidad de trabajo (research D3): bloquea el
 * expediente, valida, marca el ingreso como revisado (FR-032), crea la derivación, lo marca como
 * derivado, incorpora el documento y registra los eventos. Si algo falla no queda nada, tampoco el
 * enlace del documento.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  AreaInactivaError,
  DatosInvalidosError,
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
    if (c.desdeDerivacionId) throw sinPermisoDerivar();
    const idsDestino = c.destinos.map((d) => d.areaId);
    politica.exigirDerivarIngreso(c.usuario, expediente, idsDestino);

    const encontradas = await areas.bloquearActivas(idsDestino);
    for (const id of idsDestino) {
      const area = encontradas.find((a) => a.id === id);
      if (!area) throw new DatosInvalidosError('areaId', 'El área de destino no existe.');
      if (!area.activa) throw new AreaInactivaError();
    }

    await expedientes.marcarRevisadoSiFalta(c.expedienteId, c.usuario.id);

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
        areaSugeridaId: expediente.areaDestinoId,
        indicaciones: destino.indicaciones,
        finalidad: destino.finalidad,
        creadaEn: ahora,
      }),
    );
    await repositorio.crearOperacion(operacion);
    for (const d of derivaciones) await repositorio.insertar(d);
    await expedientes.marcarDerivado(expediente.id, c.usuario.id, ahora);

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
          politica: this.deps.configuracion,
        },
      });
    }
    return {
      operacionId: operacion.id,
      derivaciones: await this.vistas(derivaciones, documento),
      repetida: false,
    };
  }

  private async repetida(
    previa: OperacionRegistrada,
    c: DerivarExpedienteComando,
  ): Promise<ResultadoDerivar> {
    if (previa.derivaciones.some((d) => d.expedienteId !== c.expedienteId)) {
      throw new DatosInvalidosError('Idempotency-Key', 'Esa clave ya se usó en otra operación.');
    }
    return {
      operacionId: previa.operacion.id,
      derivaciones: await this.vistas(previa.derivaciones, previa.documento),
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
