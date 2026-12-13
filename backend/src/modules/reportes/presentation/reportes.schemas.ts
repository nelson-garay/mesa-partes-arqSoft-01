/**
 * Esquema de entrada de `GET /reportes/expedientes` (T029; data-model › Periodo y Alcance; research D7;
 * FR-015, aprobación G). Estricto: campos desconocidos rechazados. El `valor` debe ser coherente con el
 * `periodo` (formato, fecha real, año de 2000 a 2100); el resultado ya trae el `Periodo` con su rango.
 * `estado` es opcional y solo de presentación (aprobación F). `areaId` es un uuid: si lo puede usar o no,
 * lo decide `alcanceDe` según el rol (ADR-021), no este esquema.
 */
import { z } from 'zod';
import { DatosInvalidosError } from '../../../shared/errores.js';
import { ESTADOS_DEL_REPORTE } from '../domain/estado-reporte.js';
import { TIPOS_DE_PERIODO, crearPeriodo, type Periodo } from '../domain/periodo.js';

export interface FiltrosReporteEntrada {
  periodo: Periodo;
  estado: (typeof ESTADOS_DEL_REPORTE)[number] | null;
  areaId: string | null;
}

export const esquemaFiltrosReporte = z
  .strictObject({
    periodo: z.enum(TIPOS_DE_PERIODO as [string, ...string[]]),
    valor: z.string(),
    estado: z.enum(ESTADOS_DEL_REPORTE as unknown as [string, ...string[]]).optional(),
    areaId: z.uuid().optional(),
  })
  .transform((v, ctx): FiltrosReporteEntrada => {
    let periodo: Periodo;
    try {
      periodo = crearPeriodo(v.periodo as Periodo['tipo'], v.valor);
    } catch (error) {
      if (!(error instanceof DatosInvalidosError)) throw error;
      ctx.issues.push({
        code: 'custom',
        input: v.valor,
        path: ['valor'],
        message: error.errores[0]?.mensaje ?? 'El valor no es válido.',
      });
      return z.NEVER;
    }
    return {
      periodo,
      estado: (v.estado ?? null) as FiltrosReporteEntrada['estado'],
      areaId: v.areaId ?? null,
    };
  });
