/**
 * Consultar el reporte (T020; FR-001 a FR-007, FR-014): pide a la lectura los conteos por combinación de
 * hechos, calcula el estado con la precedencia del dominio y arma el `Reporte`. El filtro `estado` es
 * solo de presentación (aprobación F): la consulta es la misma y la respuesta trae siempre los cuatro
 * estados y el total. Solo ve puertos del dominio: no importa de otros módulos (FR-022).
 */
import type { Reloj } from '../../../shared/reloj.js';
import type { Alcance } from '../domain/alcance-tipos.js';
import type { EstadoReporte } from '../domain/estado-reporte.js';
import type { Periodo } from '../domain/periodo.js';
import type { LecturaDeConteos } from '../domain/puertos.js';
import { AVISO_ESTADO_ACTUAL, conteosDesdeFilas, type Reporte } from '../domain/reporte.js';

export interface EntradaConsultarReporte {
  periodo: Periodo;
  /** Ya decidido por el servidor según el rol (`alcanceDe`, Fase 2); aquí se acepta tal cual. */
  alcance: Alcance;
  filtros: { estado: EstadoReporte | null; areaId: string | null };
}

export interface DependenciasConsultarReporte {
  lectura: LecturaDeConteos;
  reloj: Reloj;
}

export class ConsultarReporteUseCase {
  constructor(private readonly deps: DependenciasConsultarReporte) {}

  async ejecutar(entrada: EntradaConsultarReporte): Promise<Reporte> {
    const filas = await this.deps.lectura.contarPorHechos(entrada.periodo, entrada.alcance);
    const conteos = conteosDesdeFilas(filas);
    return {
      periodo: entrada.periodo,
      alcance: entrada.alcance,
      filtros: { estado: entrada.filtros.estado, areaId: entrada.filtros.areaId },
      estadoDestacado: entrada.filtros.estado,
      ...conteos,
      generadoEn: this.deps.reloj.ahora(),
      avisoEstadoActual: AVISO_ESTADO_ACTUAL,
    };
  }
}
