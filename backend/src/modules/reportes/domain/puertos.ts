/**
 * Puertos del dominio de Reportes (T012; contracts/api-publica-modulos.md). Los declara `reportes` y los
 * implementa su propia infraestructura (`LecturaDeConteos`, con el `pool`) o `aplicacion.ts`. Así
 * `reportes` no importa a nadie (FR-022).
 */
import type { Alcance } from './alcance-tipos.js';
import type { ConteoPorHechos } from './estado-reporte.js';
import type { DatosDelInforme } from './informe-lineas.js';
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

// ---------------------------------------------------------------------------- Informe PDF (ADR-022)

/**
 * El evento que deja la generación del informe (data-model §6). Es estructuralmente compatible con
 * `historial.registrarEvento` (que acepta más acciones, entidades y actores): `reportes` no importa
 * Historial; `aplicacion.ts` lo inyecta (FR-022).
 */
export interface EventoDeReporte {
  actor: {
    tipo: 'USUARIO';
    id: string;
    nombreUsuario: string;
    rol: string;
    areaId: string;
    areaNombre: string;
  };
  accion: 'REPORTE_EXPEDIENTES_GENERADO';
  /** Sin `id`: un informe no es un registro de la base. */
  entidad: { tipo: 'REPORTE'; etiqueta: string };
  detalle: {
    periodo: string;
    valor: string;
    estado: string | null;
    areaId: string | null;
    formato: 'PDF';
    generadoEn: string;
  };
}

export interface RegistroHistorial {
  /** Anexa el evento. Si rechaza, el informe NO se genera ni se entrega (ADR-022, FR-020). */
  registrar(evento: EventoDeReporte): Promise<unknown>;
}

export interface GeneradorInformeReporte {
  generar(datos: DatosDelInforme): Promise<Buffer>;
}
