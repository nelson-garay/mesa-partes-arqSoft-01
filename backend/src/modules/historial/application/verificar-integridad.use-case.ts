/**
 * VerificarIntegridadUseCase (T079; FR-029, SC-002; research D3).
 * - Fija el último evento al empezar y recorre el historial hasta él en lotes de 5 000, ordenados
 *   por secuencia, comparando cada evento con la cadena y con su línea del ancla (RevisionCadena).
 * - Las líneas del ancla posteriores a ese evento son eventos confirmados durante la verificación
 *   (se verificarán la próxima vez) o eventos borrados: se consulta cuáles existen.
 * - Resultado CORRECTA, ALTERADA o ERROR. En la misma transacción: guarda el resultado, crea una
 *   alerta si es ALTERADA o ERROR, y registra INTEGRIDAD_VERIFICADA, INTEGRIDAD_ALTERADA o
 *   INTEGRIDAD_ERROR con el actor SISTEMA (toda verificación queda en el historial).
 * - Si algo falla a mitad de camino, la verificación termina en ERROR (FALLO_INTERNO) con alerta:
 *   nunca queda sin resultado ni se da por correcta.
 */
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { Ancla } from '../domain/ancla.port.js';
import type { AccionEvento, NuevoEvento } from '../domain/evento.js';
import type {
  FinVerificacion,
  RepositorioVerificaciones,
} from '../domain/verificacion.repository.js';
import {
  RevisionCadena,
  type MotivoError,
  type OrigenVerificacion,
  type ResultadoVerificacion,
  type VerificacionIntegridad,
} from '../domain/verificacion-integridad.js';
import { ReglaNegocioError } from '../../../shared/errores.js';

/** Lo que el caso de uso necesita para dejar constancia en el historial. */
export interface RegistroEventos {
  registrarEvento(evento: NuevoEvento): Promise<unknown>;
}

interface Registro {
  error(datos: object, mensaje: string): void;
  warn(datos: object, mensaje: string): void;
  info(datos: object, mensaje: string): void;
}

export interface DependenciasVerificarIntegridad {
  verificaciones: RepositorioVerificaciones;
  ancla: Pick<Ancla, 'leerPorSecuencia'>;
  historial: RegistroEventos;
  uow: UnidadDeTrabajo;
  reloj: Reloj;
  logger: Registro;
  /** Eventos por lote (research D3: 5 000). */
  tamanoLote?: number;
}

const ACCION_POR_RESULTADO: Record<ResultadoVerificacion, AccionEvento> = {
  CORRECTA: 'INTEGRIDAD_VERIFICADA',
  ALTERADA: 'INTEGRIDAD_ALTERADA',
  ERROR: 'INTEGRIDAD_ERROR',
};

const aNumero = (valor: bigint | null) => (valor === null ? null : Number(valor));

export class VerificarIntegridadUseCase {
  private readonly tamanoLote: number;

  constructor(private readonly d: DependenciasVerificarIntegridad) {
    this.tamanoLote = d.tamanoLote ?? 5000;
  }

  /** Ejecuta una verificación PENDIENTE (la tarea de pg-boss). Si ya no está PENDIENTE, no hace nada. */
  async ejecutar(verificacionId: string): Promise<VerificacionIntegridad | null> {
    const { verificaciones, reloj } = this.d;
    if (!(await verificaciones.iniciar(verificacionId, reloj.ahora()))) {
      return verificaciones.obtener(verificacionId);
    }

    let fin: FinVerificacion;
    try {
      fin = await this.recorrer();
    } catch (error) {
      this.d.logger.error(
        { err: error, verificacionId },
        'La verificación de integridad del historial no pudo completarse',
      );
      fin = finConError('FALLO_INTERNO');
    }
    return this.finalizar(verificacionId, fin);
  }

  /**
   * La verificación diaria (tarea programada). Usa el id del trabajo de pg-boss como id de la
   * verificación (data-model.md › verificacion_integridad.id). Si hay otra en curso, no hace nada.
   */
  async ejecutarProgramada(id?: string): Promise<VerificacionIntegridad | null> {
    let verificacion: VerificacionIntegridad;
    try {
      verificacion = await this.d.verificaciones.crear({
        ...(id === undefined ? {} : { id }),
        origen: 'PROGRAMADA',
        solicitadaPor: null,
      });
    } catch (error) {
      if (error instanceof ReglaNegocioError && error.codigo === 'VERIFICACION_EN_CURSO') {
        this.d.logger.warn({}, 'Se omite la verificación programada: ya hay una en curso');
        return null;
      }
      throw error;
    }
    return this.ejecutar(verificacion.id);
  }

  /** Al arrancar: las verificaciones que quedaron EN_CURSO se interrumpieron (ERROR, con alerta). */
  async recuperarInterrumpidas(): Promise<number> {
    const interrumpidas = await this.d.verificaciones.enCurso();
    for (const id of interrumpidas) await this.finalizarConError(id, 'INTERRUMPIDA');
    return interrumpidas.length;
  }

  /** Termina en ERROR una verificación que no pudo ejecutarse (con alerta y evento). */
  finalizarConError(verificacionId: string, motivo: MotivoError) {
    return this.finalizar(verificacionId, finConError(motivo));
  }

  private async recorrer(): Promise<FinVerificacion> {
    const { verificaciones, ancla } = this.d;
    // Primero el último evento y después el ancla: toda línea de un evento hasta ese punto ya se
    // escribió (se anexa al confirmar), salvo los milisegundos que median (research D3).
    const hasta = await verificaciones.ultimaSecuencia();
    const lineas = await ancla.leerPorSecuencia();
    const revision = new RevisionCadena(lineas);

    if (hasta !== null) {
      let despuesDe = 0n;
      for (;;) {
        const lote = await verificaciones.leerEventos(despuesDe, hasta, this.tamanoLote);
        if (lote.length === 0) break;
        revision.revisarLote(lote);
        despuesDe = lote[lote.length - 1]!.secuencia;
        if (lote.length < this.tamanoLote || despuesDe >= hasta) break;
      }
    }

    const posteriores = revision.lineasPosteriores();
    if (posteriores.length > 0) {
      const existentes = await verificaciones.secuenciasExistentes(posteriores);
      revision.marcarBorradas(posteriores.filter((s) => !existentes.has(s)));
    }
    return revision.resultado();
  }

  private async finalizar(
    verificacionId: string,
    fin: FinVerificacion,
  ): Promise<VerificacionIntegridad | null> {
    const { verificaciones, historial, uow, reloj } = this.d;
    await uow.ejecutar(async () => {
      const verificacion = await verificaciones.obtener(verificacionId);
      await verificaciones.finalizar(verificacionId, fin, reloj.ahora());
      if (fin.estado !== 'CORRECTA') await verificaciones.crearAlerta(verificacionId);
      await historial.registrarEvento({
        actor: { tipo: 'SISTEMA' },
        accion: ACCION_POR_RESULTADO[fin.estado],
        entidad: { tipo: 'HISTORIAL', id: verificacionId, etiqueta: 'Verificación de integridad' },
        detalle: detalleDelEvento(
          verificacionId,
          verificacion?.origen,
          verificacion?.solicitadaPor,
          fin,
        ),
      });
    });
    this.d.logger.info(
      { verificacionId, estado: fin.estado, eventosVerificados: fin.eventosVerificados },
      'Verificación de integridad del historial terminada',
    );
    return verificaciones.obtener(verificacionId);
  }
}

function finConError(motivo: MotivoError): FinVerificacion {
  return {
    estado: 'ERROR',
    eventosVerificados: 0,
    ultimaSecuencia: null,
    primeraSecuenciaAfectada: null,
    detalle: { hallazgos: [], motivo },
  };
}

/** Detalle del evento INTEGRIDAD_*: el resultado completo, en JSON (sin bigint). */
function detalleDelEvento(
  verificacionId: string,
  origen: OrigenVerificacion | undefined,
  solicitadaPor: string | null | undefined,
  fin: FinVerificacion,
): Record<string, unknown> {
  return {
    verificacionId,
    origen: origen ?? null,
    solicitadaPor: solicitadaPor ?? null,
    resultado: fin.estado,
    eventosVerificados: fin.eventosVerificados,
    ultimaSecuencia: aNumero(fin.ultimaSecuencia),
    primeraSecuenciaAfectada: aNumero(fin.primeraSecuenciaAfectada),
    hallazgos: fin.detalle.hallazgos.map((h) => ({
      tipo: h.tipo,
      primeraSecuencia: Number(h.primeraSecuencia),
      total: h.total,
    })),
    ...(fin.detalle.motivo ? { motivo: fin.detalle.motivo } : {}),
  };
}
