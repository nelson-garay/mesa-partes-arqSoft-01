/**
 * SubsanarExpedienteUseCase (HU12, RF18, RF19; ADR-025, ADR-026, ADR-030). Se llama con las
 * credenciales YA verificadas por Consulta. Dos fases:
 *
 *  1. Fuera de la transacción: cada archivo ya escrito en temporal/ se valida por su contenido
 *     (misma regla que la recepción). Si alguno se rechaza, no se incorpora nada.
 *  2. Una sola unidad de trabajo (ADR-011): bloqueo del expediente → idempotencia → archivado →
 *     observación vigente → reemplazos vigentes → confirmar los archivos → guardar la subsanación y
 *     sus documentos → eventos. Si algo falla, no queda subsanación, ni documentos en `documentos/`, ni
 *     eventos (FR-026, SC-006). La observación sigue vigente.
 *
 * El actor es el administrado identificado por el expediente. Nunca se registra la clave ni el
 * contenido de los archivos. Quien llama quita los temporales si esto lanza (ver `SubsanarUseCase`).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  DatosInvalidosError,
  EnvioInvalidoError,
  ExpedienteArchivadoError,
  NoEncontradoError,
  SinObservacionVigenteError,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { ArchivosSubsanacion } from '../domain/archivos-subsanacion.port.js';
import type { CompuertaExpediente } from '../domain/compuerta-expediente.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import {
  resolverDeclaraciones,
  versionesVigentes,
  type DeclaracionDeDocumento,
} from '../domain/documento-version.js';
import type {
  DocumentoSubsanacion,
  RepositorioObservaciones,
  Subsanacion,
} from '../domain/observacion.repository.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';

export interface ArchivoRecibido {
  /** El nombre del archivo ya escrito en temporal/. */
  id: string;
  nombreOriginal: string;
  /** SHA-256 en hexadecimal, calculado mientras se escribía. */
  sha256: string;
}

export interface EntradaSubsanar {
  expediente: { id: string; codigo: string };
  claveIdempotencia: string;
  declaraciones: DeclaracionDeDocumento[];
  archivos: ArchivoRecibido[];
  /** 32 bytes aleatorios de la petición, dueño efímero del adjunto temporal (ADR-026). */
  duenoEfimero: Buffer;
}

export interface SubsanacionRecibida {
  tipo: 'RECIBIDA';
  repetida: boolean;
  subsanacionId: string;
  recibidaEn: Date;
  documentos: Array<{ nombre: string; accion: 'AGREGA' | 'REEMPLAZA' }>;
}

export interface DependenciasSubsanar {
  compuerta: Pick<CompuertaExpediente, 'bloquear'>;
  expedientes: ConsultaExpedientes;
  repositorio: Pick<
    RepositorioObservaciones,
    | 'vigenteDe'
    | 'buscarSubsanacionPorClave'
    | 'insertarSubsanacion'
    | 'insertarDocumento'
    | 'documentosDeExpediente'
    | 'documentosDeSubsanacion'
  >;
  archivos: ArchivosSubsanacion;
  historial: RegistroHistorial;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
  /** Límite técnico (FR-038), no una regla institucional. */
  maxArchivos: number;
}

const hex = (b: Buffer) => b.toString('hex');

export class SubsanarExpedienteUseCase {
  constructor(private readonly deps: DependenciasSubsanar) {}

  async presentar(e: EntradaSubsanar): Promise<SubsanacionRecibida> {
    this.validarForma(e);
    const identidad = await this.deps.expedientes.identidadParaHistorial(e.expediente.id);
    if (identidad === null) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    // Fase 1: validar el contenido de cada archivo, fuera de la transacción.
    for (const a of e.archivos) {
      await this.deps.archivos.subirTemporal(
        { id: a.id, nombreOriginal: a.nombreOriginal },
        e.duenoEfimero,
      );
    }
    // Fase 2: todo o nada.
    const confirmadas: string[] = [];
    try {
      return await this.deps.uow.ejecutar(() => this.registrar(e, identidad, confirmadas));
    } catch (error) {
      // La transacción se revirtió: se quitan los enlaces que ya se habían creado en documentos/.
      await Promise.all(
        confirmadas.map((ruta) => this.deps.archivos.descartar(ruta).catch(() => undefined)),
      );
      throw error;
    }
  }

  private validarForma(e: EntradaSubsanar): void {
    if (e.archivos.length === 0) {
      throw new DatosInvalidosError('archivos', 'Adjunte al menos un archivo.');
    }
    if (e.archivos.length > this.deps.maxArchivos) {
      throw new DatosInvalidosError(
        'archivos',
        `Un envío admite como máximo ${this.deps.maxArchivos} archivos.`,
      );
    }
    if (e.declaraciones.length !== e.archivos.length) {
      throw new DatosInvalidosError(
        'declaraciones',
        'Debe haber una declaración por cada archivo y en el mismo orden.',
      );
    }
    // Un archivo repetido dentro del envío descuadraría las declaraciones (ADR-025, punto 8).
    const huellas = new Set<string>();
    for (const a of e.archivos) {
      if (huellas.has(a.sha256)) {
        throw new EnvioInvalidoError('ARCHIVO_REPETIDO', 'El envío tiene un archivo repetido.');
      }
      huellas.add(a.sha256);
    }
  }

  private async registrar(
    e: EntradaSubsanar,
    identidad: string,
    confirmadas: string[],
  ): Promise<SubsanacionRecibida> {
    const { compuerta, repositorio, expedientes, archivos, historial, reloj } = this.deps;
    const { archivado } = await compuerta.bloquear(e.expediente.id);

    const previa = await repositorio.buscarSubsanacionPorClave(
      e.expediente.id,
      e.claveIdempotencia,
    );
    if (previa) return this.repetida(previa);
    if (archivado) throw new ExpedienteArchivadoError();
    const vigente = await repositorio.vigenteDe(e.expediente.id);
    if (!vigente) throw new SinObservacionVigenteError();

    const [presentados, deSubsanaciones] = await Promise.all([
      expedientes.documentosPresentados(e.expediente.id),
      repositorio.documentosDeExpediente(e.expediente.id),
    ]);
    const resueltas = resolverDeclaraciones(
      e.declaraciones,
      versionesVigentes(
        presentados.map((d) => ({
          id: d.id,
          clase: d.clase,
          nombre: d.nombreOriginal,
          incorporadoEn: d.incorporadoEn,
        })),
        deSubsanaciones.map((d) => ({
          id: d.id,
          clase: d.clase,
          nombre: d.nombreOriginal,
          incorporadoEn: d.incorporadoEn,
          reemplazaDocumentoId: d.reemplazaDocumentoId,
        })),
      ),
    );

    const ahora = reloj.ahora();
    const subsanacion: Subsanacion = {
      id: uuidv7(),
      observacionId: vigente.id,
      expedienteId: e.expediente.id,
      claveIdempotencia: e.claveIdempotencia,
      recibidaEn: ahora,
    };
    await repositorio.insertarSubsanacion(subsanacion);

    const documentos: DocumentoSubsanacion[] = [];
    for (const [i, a] of e.archivos.entries()) {
      const declarada = resueltas[i]!;
      const confirmado = await archivos.confirmar(a.id, e.duenoEfimero);
      confirmadas.push(confirmado.ruta);
      const documento: DocumentoSubsanacion = {
        // La ruta termina en el id del documento (CHECK documento_subsanacion_ruta_valida).
        id: confirmado.ruta.slice(-36),
        subsanacionId: subsanacion.id,
        expedienteId: e.expediente.id,
        orden: i + 1,
        accion: declarada.accion,
        clase: declarada.clase,
        reemplazaDocumentoId: declarada.reemplaza?.id ?? null,
        reemplazaOrigen: declarada.reemplaza?.origen ?? null,
        nombreOriginal: confirmado.nombreOriginal,
        tipoMime: confirmado.tipoMime,
        tamanoBytes: confirmado.tamanoBytes,
        sha256: confirmado.sha256,
        ruta: confirmado.ruta,
        incorporadoEn: ahora,
      };
      await repositorio.insertarDocumento(documento);
      documentos.push(documento);
    }

    const actor = { tipo: 'ADMINISTRADO' as const, nombreUsuario: identidad };
    const entidad = {
      tipo: 'EXPEDIENTE' as const,
      id: e.expediente.id,
      etiqueta: e.expediente.codigo,
    };
    // Primero los documentos y al final la subsanación (ADR-030, punto 3). Sin la clave ni el contenido.
    for (const d of documentos) {
      await historial.registrar(
        {
          accion:
            d.accion === 'AGREGA'
              ? 'DOCUMENTO_SUBSANACION_INCORPORADO'
              : 'DOCUMENTO_SUBSANACION_REEMPLAZADO',
          entidad,
          detalle: {
            subsanacionId: subsanacion.id,
            documentoId: d.id,
            nombre: d.nombreOriginal,
            tipoMime: d.tipoMime,
            tamanoBytes: d.tamanoBytes,
            huella: hex(d.sha256),
            ...(d.accion === 'REEMPLAZA'
              ? { reemplazaDocumentoId: d.reemplazaDocumentoId, reemplazaOrigen: d.reemplazaOrigen }
              : {}),
          },
        },
        actor,
      );
    }
    const reemplazados = documentos.filter((d) => d.accion === 'REEMPLAZA').length;
    await historial.registrar(
      {
        accion: 'SUBSANACION_RECIBIDA',
        entidad,
        detalle: {
          subsanacionId: subsanacion.id,
          observacionId: vigente.id,
          documentos: documentos.length,
          agregados: documentos.length - reemplazados,
          reemplazados,
        },
      },
      actor,
    );
    return {
      tipo: 'RECIBIDA',
      repetida: false,
      subsanacionId: subsanacion.id,
      recibidaEn: ahora,
      documentos: documentos.map((d) => ({ nombre: d.nombreOriginal, accion: d.accion })),
    };
  }

  private async repetida(previa: Subsanacion): Promise<SubsanacionRecibida> {
    const documentos = await this.deps.repositorio.documentosDeSubsanacion(previa.id);
    return {
      tipo: 'RECIBIDA',
      repetida: true,
      subsanacionId: previa.id,
      recibidaEn: previa.recibidaEn,
      documentos: documentos.map((d) => ({ nombre: d.nombreOriginal, accion: d.accion })),
    };
  }
}
