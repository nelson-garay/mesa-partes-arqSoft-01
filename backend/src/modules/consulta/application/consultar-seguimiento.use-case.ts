/**
 * ConsultarSeguimientoUseCase (T056; historia 3, FR-012 a FR-019): el estado, el área actual, el
 * recorrido y las respuestas de un expediente, con código y clave. La autenticación (orden fijo de
 * research D4) la hace `AutenticadorConsulta`. El modelo devuelto es la lista blanca del
 * administrado (FR-014).
 */
import { areaActualId, calcularEstado } from '../domain/estado-publico.js';
import type { NombresDeAreas } from '../domain/nombres-de-areas.port.js';
import { armarRecorrido } from '../domain/recorrido-publico.js';
import type { ObservacionesPublicas } from '../domain/observaciones-publicas.port.js';
import type { RegistroHistorial } from '../domain/registro-historial.port.js';
import type { RespuestasPublicas } from '../domain/respuestas-publicas.port.js';
import type { SeguimientoDeDerivacion } from '../domain/seguimiento-publico.port.js';
import type { SeguimientoPublico } from '../domain/seguimiento-publico.js';
import { MESA_DE_PARTES, NOMBRES_DE_ESTADO, OTRA_AREA } from '../domain/textos-publicos.js';
import type { AutenticadorConsulta, EntradaDeConsulta } from './autenticador-consulta.js';

export type ResultadoDeConsulta =
  | { tipo: 'OK'; seguimiento: SeguimientoPublico }
  | { tipo: 'NO_AUTORIZADO' }
  | { tipo: 'BLOQUEADO' };

export class ConsultarSeguimientoUseCase {
  constructor(
    private readonly deps: {
      autenticador: AutenticadorConsulta;
      seguimiento: SeguimientoDeDerivacion;
      respuestas: RespuestasPublicas;
      nombres: NombresDeAreas;
      historial: RegistroHistorial;
      /** 004: sin él, el seguimiento nunca trae `observacion` (el cuerpo de 005 queda idéntico). */
      observaciones?: ObservacionesPublicas;
    },
  ) {}

  async ejecutar(entrada: EntradaDeConsulta): Promise<ResultadoDeConsulta> {
    const auth = await this.deps.autenticador.autenticar(entrada);
    if (auth.tipo === 'DENEGADO') return { tipo: 'NO_AUTORIZADO' };
    if (auth.tipo === 'BLOQUEADO') return { tipo: 'BLOQUEADO' };
    const { expediente } = auth;

    const [hechos, respuestas, observacion] = await Promise.all([
      this.deps.seguimiento.hechosDe(expediente.id),
      this.deps.respuestas.deExpediente(expediente.id),
      this.deps.observaciones?.vigenteDe(expediente.id) ?? null,
    ]);
    // Solo si hay una vigente se piden sus documentos; nada de esto entra a `calcularEstado` (ADR-028).
    const documentosVigentes =
      observacion && this.deps.observaciones
        ? await this.deps.observaciones.documentosVigentes(expediente.id)
        : [];
    const actual = areaActualId(hechos.derivaciones);
    const ids = [
      ...new Set([
        ...hechos.derivaciones.map((d) => d.areaDestinoId),
        ...(hechos.archivo?.areaId ? [hechos.archivo.areaId] : []),
        ...(actual ? [actual] : []),
      ]),
    ];
    const nombres = await this.deps.nombres.nombres(ids);
    const estado = calcularEstado({
      derivaciones: hechos.derivaciones,
      respuestas,
      archivo: hechos.archivo,
    });

    await this.deps.historial.registrar({
      accion: 'SEGUIMIENTO_CONSULTADO',
      entidad: { tipo: 'EXPEDIENTE', id: expediente.id, etiqueta: expediente.codigo },
      detalle: { origen: auth.origenAbreviado },
    });

    return {
      tipo: 'OK',
      seguimiento: {
        codigo: expediente.codigo,
        estado,
        estadoTexto: NOMBRES_DE_ESTADO[estado],
        areaActual: actual === null ? MESA_DE_PARTES : (nombres.get(actual) ?? OTRA_AREA),
        tipoTramite: expediente.tipoTramite,
        recibidoEn: expediente.recibidoEn,
        recorrido: armarRecorrido({
          recibidoEn: expediente.recibidoEn,
          derivaciones: hechos.derivaciones,
          respuestas,
          archivo: hechos.archivo,
          nombres,
        }),
        respuestas: respuestas.map((r) => ({
          id: r.id,
          area: r.areaNombre,
          en: r.registradaEn,
          texto: r.texto,
          documentos: r.documentos,
        })),
        ...(observacion
          ? {
              observacion: {
                desde: observacion.registradaEn,
                motivo: observacion.motivo,
                documentos: documentosVigentes,
              },
            }
          : {}),
      },
    };
  }
}
