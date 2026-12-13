/**
 * Conteos del reporte (T011; data-model › Reporte.total, Reporte.porEstado, Reporte.pendientes).
 * Invariante (SC-001): `total` = RECIBIDO + EN_TRAMITE + RESPONDIDO + ARCHIVADO. Si no se cumpliera
 * es un error de programación y no se entrega un número engañoso. No existe «atendidos» (FR-006).
 */
import type { Periodo } from './periodo.js';
import {
  ESTADOS_DEL_REPORTE,
  estadoDesdeHechos,
  type ConteoPorHechos,
  type EstadoReporte,
} from './estado-reporte.js';

export type ConteoPorEstado = Record<EstadoReporte, number>;

export interface ConteosDelReporte {
  total: number;
  /** Siempre los cuatro estados, con 0 si no hay. */
  porEstado: ConteoPorEstado;
  /** `RECIBIDO + EN_TRAMITE`: una agrupación, no un estado (FR-005). */
  pendientes: number;
}

const esEnteroNoNegativo = (n: number) => Number.isInteger(n) && n >= 0;

/** Valida el invariante y calcula `pendientes`. Falla (Error) si la suma no cuadra. */
export function crearConteos(datos: {
  total: number;
  porEstado: ConteoPorEstado;
}): ConteosDelReporte {
  const porEstado = {} as ConteoPorEstado;
  let suma = 0;
  for (const estado of ESTADOS_DEL_REPORTE) {
    const n = datos.porEstado[estado];
    if (!esEnteroNoNegativo(n)) {
      throw new Error(`El conteo de ${estado} no es un entero no negativo: ${String(n)}`);
    }
    porEstado[estado] = n;
    suma += n;
  }
  if (!esEnteroNoNegativo(datos.total) || datos.total !== suma) {
    throw new Error(
      `El total (${String(datos.total)}) no es la suma de los cuatro estados (${suma}).`,
    );
  }
  return {
    total: datos.total,
    porEstado,
    pendientes: porEstado.RECIBIDO + porEstado.EN_TRAMITE,
  };
}

/** Arma los conteos desde las filas por combinación de hechos (el estado se calcula aquí, no en SQL). */
export function conteosDesdeFilas(filas: readonly ConteoPorHechos[]): ConteosDelReporte {
  const porEstado: ConteoPorEstado = { RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 };
  let total = 0;
  for (const fila of filas) {
    if (!Number.isInteger(fila.cantidad) || fila.cantidad < 1) {
      throw new Error(`La cantidad de una fila debe ser un entero ≥ 1: ${String(fila.cantidad)}`);
    }
    porEstado[estadoDesdeHechos(fila)] += fila.cantidad;
    total += fila.cantidad;
  }
  return crearConteos({ total, porEstado });
}

/** El aviso que acompaña a todo reporte, en pantalla y en PDF (FR-007). */
export const AVISO_ESTADO_ACTUAL =
  'Los estados son los actuales, no los que tenía cada expediente en su fecha de ingreso.';

/** El alcance con el nombre del área, para mostrarlo (`null` si no se pudo leer; nunca falla por eso). */
export type AlcanceDelReporte =
  { tipo: 'GLOBAL' } | { tipo: 'AREA'; areaId: string; areaNombre: string | null };

/** El resultado del caso de uso (data-model › Reporte). */
export interface Reporte extends ConteosDelReporte {
  periodo: Periodo;
  alcance: AlcanceDelReporte;
  /** Eco de lo que pidió el usuario; el servidor no oculta nada por ellos (aprobación F). */
  filtros: { estado: EstadoReporte | null; areaId: string | null };
  /** El estado que la pantalla destaca (el filtro `estado`, solo de presentación). */
  estadoDestacado: EstadoReporte | null;
  generadoEn: Date;
  avisoEstadoActual: string;
}
