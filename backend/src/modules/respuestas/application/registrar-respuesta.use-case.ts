/**
 * RegistrarRespuestaUseCase (T022; historia 1, research D11 y D12). Una sola unidad de trabajo
 * (ADR-011): toma el bloqueo por expediente por la compuerta, aplica la política con el estado ya
 * visible, confirma los documentos (ADR-012), guarda, registra los eventos y encola el aviso. Si
 * algo falla no queda nada, tampoco el enlace de los documentos. No cambia las derivaciones
 * (FR-005).
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import {
  AccesoDenegadoError,
  CorreccionInvalidaError,
  DatosInvalidosError,
  NoEncontradoError,
} from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { uuidv7 } from '../../../shared/uuid.js';
import type { ArchivosRespuesta } from '../domain/archivos-respuesta.port.js';
import type { CompuertaExpediente } from '../domain/compuerta-expediente.port.js';
import type { ConsultaExpedientes } from '../domain/consulta-expedientes.port.js';
import { idDeDocumento, type DocumentoRespuesta } from '../domain/documento-respuesta.js';
import type { Notificador } from '../domain/notificador.port.js';
import type { PoliticaRespuesta } from '../domain/politica-respuesta.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RepositorioRespuestas } from '../domain/respuesta.repository.js';
import { Respuesta } from '../domain/respuesta.js';
import { avisoDe, type AvisoVista } from './estado-aviso.js';

export interface UsuarioQueResponde {
  id: string;
  nombreUsuario: string;
  rol: string;
  areaId: string;
  areaNombre: string;
}

export interface RegistrarRespuestaComando {
  expedienteId: string;
  usuario: UsuarioQueResponde;
  claveIdempotencia: string;
  texto: string;
  /** Ids de adjuntos temporales propios (`/respuestas/adjuntos`). */
  adjuntoIds: string[];
  corrigeId: string | null;
}

export interface ResultadoRegistrarRespuesta {
  respuesta: Respuesta;
  documentos: DocumentoRespuesta[];
  aviso: AvisoVista;
  repetida: boolean;
}

export interface DependenciasRegistrarRespuesta {
  compuerta: Pick<CompuertaExpediente, 'adquirir'>;
  expedientes: ConsultaExpedientes;
  repositorio: Pick<
    RepositorioRespuestas,
    'buscarPorClave' | 'buscar' | 'insertar' | 'insertarDocumento'
  >;
  archivos: Pick<ArchivosRespuesta, 'confirmar' | 'descartar'>;
  notificador: Pick<Notificador, 'programarAviso' | 'estadosDe'>;
  historial: RegistroHistorial;
  politica: PoliticaRespuesta;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
}

export class RegistrarRespuestaUseCase {
  constructor(private readonly deps: DependenciasRegistrarRespuesta) {}

  async ejecutar(c: RegistrarRespuestaComando): Promise<ResultadoRegistrarRespuesta> {
    const enlazados: string[] = [];
    try {
      return await this.deps.uow.ejecutar(() => this.registrar(c, enlazados));
    } catch (error) {
      for (const ruta of enlazados) await this.deps.archivos.descartar(ruta);
      if (error instanceof AccesoDenegadoError) await this.registrarDenegado(c, error);
      throw error;
    }
  }

  private async registrar(
    c: RegistrarRespuestaComando,
    enlazados: string[],
  ): Promise<ResultadoRegistrarRespuesta> {
    const { compuerta, expedientes, repositorio, politica, historial, notificador } = this.deps;
    // Sección crítica por expediente: lo que otra persona hizo mientras se esperaba ya es visible.
    const estado = await compuerta.adquirir(c.expedienteId, c.usuario.areaId);

    const previa = await repositorio.buscarPorClave(c.usuario.id, c.claveIdempotencia);
    if (previa) return this.repetida(previa, c);

    const expediente = await expedientes.obtener(c.expedienteId);
    if (!expediente) {
      throw new NoEncontradoError('No se encontró el expediente.', 'EXPEDIENTE_NO_ENCONTRADO');
    }
    politica.exigirPuedeResponder(c.usuario, estado);

    const ahora = this.deps.reloj.ahora();
    const respuesta = Respuesta.crear({
      id: uuidv7(),
      expedienteId: expediente.id,
      expedienteCodigo: expediente.codigo,
      areaId: c.usuario.areaId,
      areaNombre: c.usuario.areaNombre,
      responsableId: c.usuario.id,
      responsableRol: c.usuario.rol,
      texto: c.texto,
      corrigeId: c.corrigeId,
      // El aviso se identifica antes de guardar: la respuesta, inmutable, conserva el envío (D12).
      envioId: expediente.tieneCorreo ? uuidv7() : null,
      claveIdempotencia: c.claveIdempotencia,
      registradaEn: ahora,
    });
    if (c.corrigeId) await this.exigirCorreccionValida(c.corrigeId, expediente.id);

    const documentos: DocumentoRespuesta[] = [];
    for (const temporalId of c.adjuntoIds) {
      const confirmado = await this.deps.archivos.confirmar(temporalId, c.usuario.id);
      enlazados.push(confirmado.ruta);
      documentos.push({
        id: idDeDocumento(confirmado.ruta),
        respuestaId: respuesta.id,
        expedienteId: expediente.id,
        nombreOriginal: confirmado.nombreOriginal,
        tipoMime: confirmado.tipoMime,
        tamanoBytes: confirmado.tamanoBytes,
        sha256: confirmado.sha256,
        ruta: confirmado.ruta,
        incorporadoEn: ahora,
      });
    }

    await repositorio.insertar(respuesta);
    for (const d of documentos) await repositorio.insertarDocumento(d);

    const entidad = { tipo: 'EXPEDIENTE' as const, id: expediente.id, etiqueta: expediente.codigo };
    for (const d of documentos) {
      await historial.registrar({
        accion: 'DOCUMENTO_RESPUESTA_INCORPORADO',
        entidad,
        detalle: {
          respuestaId: respuesta.id,
          documentoId: d.id,
          huella: d.sha256.toString('hex'),
        },
      });
    }
    await historial.registrar({
      accion: 'RESPUESTA_REGISTRADA',
      entidad,
      detalle: {
        respuestaId: respuesta.id,
        areaId: respuesta.areaId,
        corrigeId: respuesta.corrigeId,
        documentos: documentos.length,
        aviso: respuesta.envioId !== null,
      },
    });

    if (respuesta.envioId !== null) {
      await notificador.programarAviso(
        { expedienteId: expediente.id, expedienteCodigo: expediente.codigo },
        { envioId: respuesta.envioId },
      );
    }
    return {
      respuesta,
      documentos,
      aviso: avisoDe(respuesta.envioId, new Map()),
      repetida: false,
    };
  }

  /** FR-004: la respuesta corregida debe existir y ser del mismo expediente. */
  private async exigirCorreccionValida(corrigeId: string, expedienteId: string): Promise<void> {
    const corregida = await this.deps.repositorio.buscar(corrigeId);
    if (!corregida || corregida.expedienteId !== expedienteId) throw new CorreccionInvalidaError();
  }

  private async repetida(
    previa: { respuesta: Respuesta; documentos: DocumentoRespuesta[] },
    c: RegistrarRespuestaComando,
  ): Promise<ResultadoRegistrarRespuesta> {
    if (previa.respuesta.expedienteId !== c.expedienteId) {
      throw new DatosInvalidosError('Idempotency-Key', 'Esa clave ya se usó en otra operación.');
    }
    const estados = await this.deps.notificador.estadosDe(c.expedienteId);
    return {
      respuesta: previa.respuesta,
      documentos: previa.documentos,
      aviso: avisoDe(previa.respuesta.envioId, estados),
      repetida: true,
    };
  }

  /** En su propia transacción: debe quedar aunque la respuesta se revierta (FR-015 de 001). */
  private async registrarDenegado(c: RegistrarRespuestaComando, error: AccesoDenegadoError) {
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
