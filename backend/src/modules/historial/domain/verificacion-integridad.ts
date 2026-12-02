/**
 * Verificación de integridad del historial (T075; FR-029, SC-002; research D3).
 * data-model.md › verificacion_integridad.origen, verificacion_integridad.estado,
 * verificacion_integridad.primera_secuencia_afectada, verificacion_integridad.detalle,
 * verificacion_integridad.solicitada_por, verificacion_integridad.eventos_verificados,
 * verificacion_integridad.ultima_secuencia, verificacion_integridad.iniciada_en,
 * verificacion_integridad.finalizada_en.
 *
 * `RevisionCadena` es la regla pura que recorre los eventos en orden de secuencia, lote por lote,
 * y los compara con la cadena de huellas y con el ancla externa:
 * - huella recalculada distinta de la guardada → HUELLA_INVALIDA;
 * - hueco en la secuencia → SECUENCIA_FALTANTE;
 * - huella guardada distinta de la del ancla, o una línea del ancla sin su evento (borrado, o
 *   inserción con la cadena recalculada) → NO_COINCIDE_CON_ANCLA;
 * - evento sin línea en el ancla, o ancla ausente → SIN_ANCLA.
 * Los tres primeros dan ALTERADA; si solo hay SIN_ANCLA, ERROR (nunca CORRECTA).
 */
import type { LineaAncla } from './ancla.port.js';
import { HASH_INICIAL, calcularHuella, type ContenidoEvento } from './huella.js';

export const TIPOS_HALLAZGO = [
  'HUELLA_INVALIDA',
  'SECUENCIA_FALTANTE',
  'NO_COINCIDE_CON_ANCLA',
  'SIN_ANCLA',
] as const;
export type TipoHallazgo = (typeof TIPOS_HALLAZGO)[number];

/** Hallazgos que prueban una alteración (⇒ ALTERADA). SIN_ANCLA solo impide confirmar (⇒ ERROR). */
const DE_ALTERACION: readonly TipoHallazgo[] = [
  'HUELLA_INVALIDA',
  'SECUENCIA_FALTANTE',
  'NO_COINCIDE_CON_ANCLA',
];

export type OrigenVerificacion = 'PROGRAMADA' | 'MANUAL';
export type EstadoVerificacion = 'PENDIENTE' | 'EN_CURSO' | 'CORRECTA' | 'ALTERADA' | 'ERROR';
export type ResultadoVerificacion = 'CORRECTA' | 'ALTERADA' | 'ERROR';

/** Por qué una verificación terminó en ERROR sin haber recorrido todo, o sin ancla. */
export type MotivoError = 'ANCLA_AUSENTE' | 'FALLO_INTERNO' | 'INTERRUMPIDA' | 'NO_SE_PUDO_ENCOLAR';

export interface Hallazgo {
  tipo: TipoHallazgo;
  /** Primera secuencia en la que se encontró. */
  primeraSecuencia: bigint;
  /** Cuántas secuencias lo presentan. */
  total: number;
}

export interface DetalleVerificacion {
  hallazgos: Hallazgo[];
  motivo?: MotivoError;
}

export interface VerificacionIntegridad {
  id: string;
  origen: OrigenVerificacion;
  solicitadaPor: string | null;
  estado: EstadoVerificacion;
  iniciadaEn: Date | null;
  finalizadaEn: Date | null;
  eventosVerificados: number;
  ultimaSecuencia: bigint | null;
  primeraSecuenciaAfectada: bigint | null;
  detalle: DetalleVerificacion;
}

/** Un evento tal como está guardado: su contenido y sus huellas. */
export interface EventoAlmacenado extends ContenidoEvento {
  hashAnterior: Buffer;
  hash: Buffer;
}

export interface ResultadoRevision {
  estado: ResultadoVerificacion;
  eventosVerificados: number;
  ultimaSecuencia: bigint | null;
  primeraSecuenciaAfectada: bigint | null;
  detalle: DetalleVerificacion;
}

export const ESTADOS_TERMINALES: readonly EstadoVerificacion[] = ['CORRECTA', 'ALTERADA', 'ERROR'];

export class RevisionCadena {
  private readonly hallazgos = new Map<TipoHallazgo, Hallazgo>();
  private readonly vistas = new Set<bigint>();
  private esperada = 1n;
  private hashAnterior: Buffer = HASH_INICIAL;
  private eventosVerificados = 0;
  private ultimaSecuencia: bigint | null = null;

  /** @param ancla líneas del ancla por secuencia, o `null` si el archivo no existe. */
  constructor(private readonly ancla: ReadonlyMap<bigint, LineaAncla> | null) {}

  /** Revisa el siguiente lote; los lotes deben llegar en orden de secuencia. */
  revisarLote(eventos: readonly EventoAlmacenado[]): void {
    for (const evento of eventos) this.revisar(evento);
  }

  /**
   * Líneas del ancla posteriores al último evento revisado: o son eventos confirmados después de
   * empezar la verificación, o son eventos borrados. El llamador consulta cuáles existen.
   */
  lineasPosteriores(): bigint[] {
    if (this.ancla === null) return [];
    const ultima = this.ultimaSecuencia ?? 0n;
    return [...this.ancla.keys()].filter((s) => s > ultima).sort(compararSecuencias);
  }

  /** Secuencias del ancla cuyo evento ya no existe en la tabla. */
  marcarBorradas(secuencias: readonly bigint[]): void {
    for (const s of secuencias) this.anotar('NO_COINCIDE_CON_ANCLA', s);
  }

  resultado(): ResultadoRevision {
    // Líneas del ancla dentro del tramo revisado que no tienen evento: eventos borrados.
    if (this.ancla !== null && this.ultimaSecuencia !== null) {
      for (const secuencia of this.ancla.keys()) {
        if (secuencia <= this.ultimaSecuencia && !this.vistas.has(secuencia)) {
          this.anotar('NO_COINCIDE_CON_ANCLA', secuencia);
        }
      }
    }

    let motivo: MotivoError | undefined;
    if (this.ancla === null && this.eventosVerificados > 0) {
      motivo = 'ANCLA_AUSENTE';
      this.hallazgos.set('SIN_ANCLA', {
        tipo: 'SIN_ANCLA',
        primeraSecuencia: 1n,
        total: this.eventosVerificados,
      });
    }

    const hallazgos = TIPOS_HALLAZGO.flatMap((t) => {
      const h = this.hallazgos.get(t);
      return h ? [h] : [];
    });
    const deAlteracion = hallazgos.filter((h) => DE_ALTERACION.includes(h.tipo));
    const estado: ResultadoVerificacion =
      deAlteracion.length > 0 ? 'ALTERADA' : hallazgos.length > 0 ? 'ERROR' : 'CORRECTA';
    const primeraSecuenciaAfectada =
      deAlteracion.length === 0
        ? null
        : deAlteracion.map((h) => h.primeraSecuencia).sort(compararSecuencias)[0]!;

    return {
      estado,
      eventosVerificados: this.eventosVerificados,
      ultimaSecuencia: this.ultimaSecuencia,
      primeraSecuenciaAfectada,
      detalle: motivo ? { hallazgos, motivo } : { hallazgos },
    };
  }

  private revisar(evento: EventoAlmacenado): void {
    const { secuencia } = evento;
    if (secuencia !== this.esperada) {
      // Faltan una o más secuencias (o el orden no es el esperado).
      const faltantes = secuencia > this.esperada ? Number(secuencia - this.esperada) : 1;
      this.anotar('SECUENCIA_FALTANTE', this.esperada, faltantes);
    }

    // Se recalcula con la huella GUARDADA del evento anterior: así un solo evento alterado se
    // informa en su propia secuencia, y no en todos los que le siguen.
    const recalculada = calcularHuella(this.hashAnterior, evento);
    if (!recalculada.equals(evento.hash)) this.anotar('HUELLA_INVALIDA', secuencia);

    if (this.ancla !== null) {
      const linea = this.ancla.get(secuencia);
      if (!linea) this.anotar('SIN_ANCLA', secuencia);
      else if (!linea.hash.equals(evento.hash)) this.anotar('NO_COINCIDE_CON_ANCLA', secuencia);
    }

    this.vistas.add(secuencia);
    this.hashAnterior = evento.hash;
    this.esperada = secuencia + 1n;
    this.eventosVerificados += 1;
    this.ultimaSecuencia = secuencia;
  }

  private anotar(tipo: TipoHallazgo, secuencia: bigint, cantidad = 1): void {
    const actual = this.hallazgos.get(tipo);
    if (!actual) {
      this.hallazgos.set(tipo, { tipo, primeraSecuencia: secuencia, total: cantidad });
    } else {
      actual.total += cantidad;
      if (secuencia < actual.primeraSecuencia) actual.primeraSecuencia = secuencia;
    }
  }
}

function compararSecuencias(a: bigint, b: bigint): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
