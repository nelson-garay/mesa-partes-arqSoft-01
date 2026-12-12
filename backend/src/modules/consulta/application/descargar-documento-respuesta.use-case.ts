/**
 * DescargarDocumentoRespuestaUseCase de la consulta pública (T057; escenarios 3 y 7). Verifica las
 * credenciales igual que la consulta (mismos contadores) y solo entrega documentos de RESPUESTA de
 * ese expediente: un documento de otro expediente, inexistente o presentado es la misma ausencia y
 * da el mismo resultado que una clave incorrecta. La huella se comprueba antes de entregarlo
 * (ADR-012); si no coincide, no se entrega y queda DOCUMENTO_ALTERADO.
 */
import {
  DocumentoNoVerificableError,
  type LecturaVerificada,
} from '../domain/lectura-verificada.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type {
  DocumentoDeRespuestaPublico,
  RespuestasPublicas,
} from '../domain/respuestas-publicas.port.js';
import type { AutenticadorConsulta, EntradaDeConsulta } from './autenticador-consulta.js';

export type ResultadoDeDescarga =
  | { tipo: 'OK'; contenido: Buffer; nombre: string; tipoMime: string }
  | { tipo: 'NO_AUTORIZADO' }
  | { tipo: 'BLOQUEADO' }
  | { tipo: 'ALTERADO' };

export class DescargarDocumentoRespuestaUseCase {
  constructor(
    private readonly deps: {
      autenticador: AutenticadorConsulta;
      respuestas: RespuestasPublicas;
      lectura: LecturaVerificada;
      historial: RegistroHistorial;
    },
  ) {}

  async ejecutar(
    entrada: EntradaDeConsulta & { documentoId: string },
  ): Promise<ResultadoDeDescarga> {
    let documento: DocumentoDeRespuestaPublico | null = null;
    const auth = await this.deps.autenticador.autenticar(entrada, async (expediente) => {
      documento = await this.deps.respuestas.documentoDeExpediente(
        expediente.id,
        entrada.documentoId,
      );
      return documento !== null;
    });
    if (auth.tipo === 'DENEGADO') return { tipo: 'NO_AUTORIZADO' };
    if (auth.tipo === 'BLOQUEADO') return { tipo: 'BLOQUEADO' };
    const doc = documento as DocumentoDeRespuestaPublico | null;
    if (!doc) return { tipo: 'NO_AUTORIZADO' };

    const entidad = {
      tipo: 'EXPEDIENTE' as const,
      id: auth.expediente.id,
      etiqueta: auth.expediente.codigo,
    };
    try {
      const contenido = await this.deps.lectura.leer(doc.ruta, doc.sha256);
      await this.deps.historial.registrar({
        accion: 'DOCUMENTO_RESPUESTA_DESCARGADO',
        entidad,
        detalle: { documentoId: entrada.documentoId, origen: auth.origenAbreviado },
      });
      return { tipo: 'OK', contenido, nombre: doc.nombre, tipoMime: doc.tipoMime };
    } catch (error) {
      if (!(error instanceof DocumentoNoVerificableError)) throw error;
      await this.deps.historial.registrar({
        accion: 'DOCUMENTO_ALTERADO',
        entidad,
        detalle: {
          documentoId: entrada.documentoId,
          origen: 'CONSULTA',
          faltante: error.faltante,
        },
      });
      return { tipo: 'ALTERADO' };
    }
  }
}
