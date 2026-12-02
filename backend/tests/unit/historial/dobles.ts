// Dobles en memoria para probar la verificación de integridad sin base de datos: una tabla de
// eventos encadenados, su ancla, las verificaciones y alertas, y el registro de eventos.
import type { LineaAncla } from '../../../src/modules/historial/domain/ancla.port.js';
import type { AlertaIntegridad } from '../../../src/modules/historial/domain/alerta-integridad.js';
import type { NuevoEvento } from '../../../src/modules/historial/domain/evento.js';
import {
  HASH_INICIAL,
  calcularHuella,
  type ContenidoEvento,
} from '../../../src/modules/historial/domain/huella.js';
import type { PlanificadorTareas } from '../../../src/modules/historial/domain/planificador-tareas.port.js';
import type {
  FinVerificacion,
  RepositorioVerificaciones,
  ResultadoRevisionAlerta,
} from '../../../src/modules/historial/domain/verificacion.repository.js';
import type {
  EventoAlmacenado,
  OrigenVerificacion,
  VerificacionIntegridad,
} from '../../../src/modules/historial/domain/verificacion-integridad.js';
import { ReglaNegocioError } from '../../../src/shared/errores.js';

/** Contenido de un evento de prueba con la secuencia indicada. */
export function contenido(
  secuencia: bigint,
  detalle: Record<string, unknown> = {},
): ContenidoEvento {
  return {
    secuencia,
    id: `0193a5c2-0000-7000-8000-${secuencia.toString().padStart(12, '0')}`,
    fechaHora: new Date(Date.UTC(2026, 11, 1, 14, 0, Number(secuencia % 60n))),
    actorTipo: 'SISTEMA',
    actorId: null,
    actorNombreUsuario: null,
    actorRol: null,
    actorAreaId: null,
    actorAreaNombre: null,
    accion: 'AREA_CREADA',
    entidadTipo: 'AREA',
    entidadId: `area-${secuencia}`,
    entidadEtiqueta: `Área ${secuencia}`,
    detalle: { n: Number(secuencia), ...detalle },
    eventoCorregidoId: null,
  };
}

/** Encadena los contenidos como lo hace el repositorio de PostgreSQL. */
export function encadenar(contenidos: ContenidoEvento[]): EventoAlmacenado[] {
  let anterior = HASH_INICIAL;
  return contenidos.map((c) => {
    const hash = calcularHuella(anterior, c);
    const evento = { ...c, hashAnterior: anterior, hash };
    anterior = hash;
    return evento;
  });
}

/** `n` eventos encadenados, con secuencias 1..n. */
export function cadena(n: number): EventoAlmacenado[] {
  return encadenar(Array.from({ length: n }, (_, i) => contenido(BigInt(i + 1))));
}

/** El ancla que habría escrito el sistema para esos eventos. */
export function anclaDe(eventos: EventoAlmacenado[]): Map<bigint, LineaAncla> {
  return new Map(
    eventos.map((e) => [
      e.secuencia,
      { fechaHora: e.fechaHora, secuencia: e.secuencia, hash: e.hash },
    ]),
  );
}

export class AnclaEnMemoria {
  constructor(public lineas: Map<bigint, LineaAncla> | null) {}
  fallo: Error | null = null;
  async leerPorSecuencia() {
    if (this.fallo) throw this.fallo;
    return this.lineas === null ? null : new Map(this.lineas);
  }
}

interface AlertaGuardada {
  id: string;
  verificacionId: string;
  creadaEn: Date;
  revisadaPor: string | null;
  revisadaEn: Date | null;
}

let contador = 0;
const nuevoId = () => `0193a5c2-0000-7000-9000-${(++contador).toString().padStart(12, '0')}`;

export class VerificacionesEnMemoria implements RepositorioVerificaciones {
  verificaciones = new Map<string, VerificacionIntegridad>();
  alertas: AlertaGuardada[] = [];
  /** Lotes pedidos: [desde, hasta, límite]. */
  lotes: Array<[bigint, bigint, number]> = [];
  falloAlLeer: Error | null = null;

  constructor(public eventos: EventoAlmacenado[] = []) {}

  async crear(datos: { id?: string; origen: OrigenVerificacion; solicitadaPor: string | null }) {
    const enCurso = [...this.verificaciones.values()].some(
      (v) => v.estado === 'PENDIENTE' || v.estado === 'EN_CURSO',
    );
    if (enCurso) {
      throw new ReglaNegocioError(
        'Ya hay una verificación de integridad en curso.',
        'VERIFICACION_EN_CURSO',
      );
    }
    const v: VerificacionIntegridad = {
      id: datos.id ?? nuevoId(),
      origen: datos.origen,
      solicitadaPor: datos.solicitadaPor,
      estado: 'PENDIENTE',
      iniciadaEn: null,
      finalizadaEn: null,
      eventosVerificados: 0,
      ultimaSecuencia: null,
      primeraSecuenciaAfectada: null,
      detalle: { hallazgos: [] },
    };
    this.verificaciones.set(v.id, v);
    return structuredClone(v);
  }

  async obtener(id: string) {
    const v = this.verificaciones.get(id);
    return v ? structuredClone(v) : null;
  }

  async iniciar(id: string, ahora: Date) {
    const v = this.verificaciones.get(id);
    if (!v || v.estado !== 'PENDIENTE') return false;
    v.estado = 'EN_CURSO';
    v.iniciadaEn = ahora;
    return true;
  }

  async finalizar(id: string, fin: FinVerificacion, ahora: Date) {
    const v = this.verificaciones.get(id)!;
    Object.assign(v, structuredClone(fin), { finalizadaEn: ahora });
    v.iniciadaEn ??= ahora;
  }

  async enCurso() {
    return [...this.verificaciones.values()]
      .filter((v) => v.estado === 'EN_CURSO')
      .map((v) => v.id);
  }

  async crearAlerta(verificacionId: string) {
    const id = nuevoId();
    this.alertas.push({
      id,
      verificacionId,
      creadaEn: new Date(),
      revisadaPor: null,
      revisadaEn: null,
    });
    return id;
  }

  async alertasPendientes(): Promise<AlertaIntegridad[]> {
    return this.alertas
      .filter((a) => a.revisadaEn === null)
      .map((a) => {
        const v = this.verificaciones.get(a.verificacionId)!;
        return {
          id: a.id,
          verificacionId: a.verificacionId,
          creadaEn: a.creadaEn,
          estado: v.estado as 'ALTERADA' | 'ERROR',
          primeraSecuenciaAfectada: v.primeraSecuenciaAfectada,
          hallazgos: v.detalle.hallazgos.map((h) => h.tipo),
        };
      });
  }

  async revisarAlerta(
    id: string,
    usuarioId: string,
    ahora: Date,
  ): Promise<ResultadoRevisionAlerta> {
    const a = this.alertas.find((x) => x.id === id);
    if (!a) return { resultado: 'NO_EXISTE' };
    if (a.revisadaEn) return { resultado: 'YA_REVISADA' };
    a.revisadaPor = usuarioId;
    a.revisadaEn = ahora;
    const v = this.verificaciones.get(a.verificacionId)!;
    return {
      resultado: 'REVISADA',
      alerta: {
        id: a.id,
        verificacionId: a.verificacionId,
        creadaEn: a.creadaEn,
        estado: v.estado as 'ALTERADA' | 'ERROR',
        primeraSecuenciaAfectada: v.primeraSecuenciaAfectada,
        hallazgos: v.detalle.hallazgos.map((h) => h.tipo),
      },
    };
  }

  async ultimaSecuencia() {
    if (this.falloAlLeer) throw this.falloAlLeer;
    return this.eventos.reduce<bigint | null>(
      (max, e) => (max === null || e.secuencia > max ? e.secuencia : max),
      null,
    );
  }

  async leerEventos(despuesDe: bigint, hasta: bigint, limite: number) {
    this.lotes.push([despuesDe, hasta, limite]);
    return this.eventos
      .filter((e) => e.secuencia > despuesDe && e.secuencia <= hasta)
      .sort((a, b) => (a.secuencia < b.secuencia ? -1 : 1))
      .slice(0, limite);
  }

  async secuenciasExistentes(secuencias: bigint[]) {
    const existentes = new Set(this.eventos.map((e) => e.secuencia));
    return new Set(secuencias.filter((s) => existentes.has(s)));
  }
}

export class EventosRegistrados {
  eventos: NuevoEvento[] = [];
  async registrarEvento(evento: NuevoEvento) {
    this.eventos.push(structuredClone(evento));
    return { id: nuevoId(), secuencia: BigInt(this.eventos.length) };
  }
  acciones() {
    return this.eventos.map((e) => e.accion);
  }
}

export class PlanificadorEnMemoria implements PlanificadorTareas {
  encoladas: string[] = [];
  fallo: Error | null = null;
  async encolarVerificacion(verificacionId: string) {
    if (this.fallo) throw this.fallo;
    this.encoladas.push(verificacionId);
  }
}

export const logSilencioso = {
  error: () => undefined,
  warn: () => undefined,
  info: () => undefined,
};
