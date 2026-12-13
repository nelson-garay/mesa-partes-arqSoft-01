/**
 * Consultar el reporte (T020; FR-001 a FR-007, FR-014): pide a la lectura los conteos por combinación de
 * hechos, calcula el estado con la precedencia del dominio y arma el `Reporte`. El filtro `estado` es
 * solo de presentación (aprobación F): la consulta es la misma y la respuesta trae siempre los cuatro
 * estados y el total. Solo ve puertos del dominio: no importa de otros módulos (FR-022).
 */
import { NoEncontradoError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import type { Alcance } from '../domain/alcance-tipos.js';
import type { EstadoReporte } from '../domain/estado-reporte.js';
import type { Periodo } from '../domain/periodo.js';
import type { LecturaDeConteos, NombresDeAreas } from '../domain/puertos.js';
import {
  AVISO_ESTADO_ACTUAL,
  conteosDesdeFilas,
  type AlcanceDelReporte,
  type Reporte,
} from '../domain/reporte.js';

export interface EntradaConsultarReporte {
  periodo: Periodo;
  /** Ya decidido por el servidor según el rol (`alcanceDe`, Fase 2); aquí se acepta tal cual. */
  alcance: Alcance;
  filtros: { estado: EstadoReporte | null; areaId: string | null };
}

export interface DependenciasConsultarReporte {
  lectura: LecturaDeConteos;
  reloj: Reloj;
  areas: NombresDeAreas;
}

export class ConsultarReporteUseCase {
  constructor(private readonly deps: DependenciasConsultarReporte) {}

  async ejecutar(entrada: EntradaConsultarReporte): Promise<Reporte> {
    // El área se resuelve ANTES de leer: un `areaId` inexistente del Operador es 404 y no toca los datos.
    const alcance = await this.resolverAlcance(entrada);
    const filas = await this.deps.lectura.contarPorHechos(entrada.periodo, entrada.alcance);
    const conteos = conteosDesdeFilas(filas);
    return {
      periodo: entrada.periodo,
      alcance,
      filtros: { estado: entrada.filtros.estado, areaId: entrada.filtros.areaId },
      estadoDestacado: entrada.filtros.estado,
      ...conteos,
      generadoEn: this.deps.reloj.ahora(),
      avisoEstadoActual: AVISO_ESTADO_ACTUAL,
    };
  }

  private async resolverAlcance(entrada: EntradaConsultarReporte): Promise<AlcanceDelReporte> {
    const { alcance } = entrada;
    if (alcance.tipo === 'GLOBAL') return { tipo: 'GLOBAL' };
    const areaNombre = await this.deps.areas.nombreDe(alcance.areaId);
    // `filtros.areaId` solo viene del Operador (`alcanceDe` rechaza a los demás): un área inexistente
    // pedida por filtro es 404. El área de la sesión no se cuestiona: si su nombre no se lee, se cuenta igual.
    if (areaNombre === null && entrada.filtros.areaId !== null) {
      throw new NoEncontradoError('El área indicada no existe.', 'AREA_NO_ENCONTRADA');
    }
    return { tipo: 'AREA', areaId: alcance.areaId, areaNombre };
  }
}
