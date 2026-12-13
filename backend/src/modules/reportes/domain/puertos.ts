/**
 * Puertos del dominio de Reportes (T012; contracts/api-publica-modulos.md). Los declara `reportes` y los
 * implementa su propia infraestructura (`LecturaDeConteos`, con el `pool`) o `aplicacion.ts`. Así
 * `reportes` no importa a nadie (FR-022).
 */
import type { Alcance } from './alcance-tipos.js';
import type { ConteoPorHechos } from './estado-reporte.js';
import type { Periodo } from './periodo.js';

export interface LecturaDeConteos {
  /**
   * Cuántos expedientes hay por combinación de hechos, para un periodo (hora de Lima) y un alcance.
   * Una sola sentencia de solo lectura (una sola instantánea: la suma de las filas es el total).
   * Devuelve hechos, no estados; como máximo 8 filas; vacío = cero expedientes. No devuelve ningún
   * dato de un expediente concreto.
   */
  contarPorHechos(periodo: Periodo, alcance: Alcance): Promise<ConteoPorHechos[]>;
}

export interface NombresDeAreas {
  /**
   * El nombre del área, o `null` si no existe. Una desactivada SÍ devuelve su nombre. Lo implementa
   * `aplicacion.ts` sobre Administración: `reportes` no la importa (FR-022).
   */
  nombreDe(areaId: string): Promise<string | null>;
}
