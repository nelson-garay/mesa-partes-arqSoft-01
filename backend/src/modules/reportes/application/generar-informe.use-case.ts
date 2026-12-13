/**
 * Generar el informe PDF (T062; ADR-022; FR-017 a FR-021). Orden fijo: conteos → registrar
 * `REPORTE_EXPEDIENTES_GENERADO` → generar el PDF (patrón de `recepcion/generar-cargo.use-case.ts`).
 * Si el evento no se puede registrar (el historial rechaza o no responde a tiempo), se lanza
 * `AuditoriaNoDisponibleError` y NO se genera ni se entrega el PDF. Solo el Operador (además de la
 * ruta, el caso de uso lo exige). Los filtros ya vienen validados por el esquema; el alcance se decide
 * aquí con `alcanceDe`. Solo ve puertos del dominio: no importa de otros módulos (FR-022).
 */
import { AccesoDenegadoError, AuditoriaNoDisponibleError } from '../../../shared/errores.js';
import type { Reloj } from '../../../shared/reloj.js';
import { alcanceDe } from '../domain/alcance.js';
import type { EstadoReporte } from '../domain/estado-reporte.js';
import type { Periodo } from '../domain/periodo.js';
import type {
  GeneradorInformeReporte,
  LecturaDeConteos,
  NombresDeAreas,
  RegistroHistorial,
} from '../domain/puertos.js';
import { ConsultarReporteUseCase } from './consultar-reporte.use-case.js';

export interface UsuarioDelInforme {
  id: string;
  nombreUsuario: string;
  nombreCompleto: string;
  rol: string;
  areaId: string;
  areaNombre: string;
}

export interface EntradaGenerarInforme {
  usuario: UsuarioDelInforme;
  periodo: Periodo;
  filtros: { estado: EstadoReporte | null; areaId: string | null };
}

export interface DependenciasGenerarInforme {
  lectura: LecturaDeConteos;
  reloj: Reloj;
  areas: NombresDeAreas;
  historial: RegistroHistorial;
  generador: GeneradorInformeReporte;
  /** La nombra `aplicacion.ts` (la constante de Recepción); Reportes no la importa (H). */
  institucion: string;
  /** Cuánto se espera al historial antes de darlo por caído. Por omisión 5 s. */
  esperaMaximaRegistroMs?: number;
}

const ESPERA_POR_OMISION_MS = 5000;

export class GenerarInformeUseCase {
  private readonly consultar: ConsultarReporteUseCase;

  constructor(private readonly deps: DependenciasGenerarInforme) {
    this.consultar = new ConsultarReporteUseCase({
      lectura: deps.lectura,
      reloj: deps.reloj,
      areas: deps.areas,
    });
  }

  async ejecutar(entrada: EntradaGenerarInforme): Promise<Buffer> {
    const { usuario, periodo, filtros } = entrada;
    if (usuario.rol !== 'OPERADOR_MESA_PARTES') {
      throw new AccesoDenegadoError('Solo el Operador de Mesa de Partes genera el informe.');
    }
    const alcance = alcanceDe(
      { rol: usuario.rol, areaId: usuario.areaId },
      { areaId: filtros.areaId },
    );
    // 1. Conteos (si falla, no hay nada que auditar ni entregar).
    const reporte = await this.consultar.ejecutar({ periodo, alcance, filtros });

    // 2. El evento va ANTES de generar: si no se puede registrar, no se entrega (ADR-022).
    await this.registrar({
      actor: {
        tipo: 'USUARIO',
        id: usuario.id,
        nombreUsuario: usuario.nombreUsuario,
        rol: usuario.rol,
        areaId: usuario.areaId,
        areaNombre: usuario.areaNombre,
      },
      accion: 'REPORTE_EXPEDIENTES_GENERADO',
      entidad: {
        tipo: 'REPORTE',
        etiqueta: `Reporte de expedientes ${periodo.tipo} ${periodo.valor}`,
      },
      detalle: {
        periodo: periodo.tipo,
        valor: periodo.valor,
        estado: filtros.estado,
        areaId: filtros.areaId,
        formato: 'PDF',
        generadoEn: reporte.generadoEn.toISOString(),
      },
    });

    // 3. El PDF.
    return this.deps.generador.generar({
      institucion: this.deps.institucion,
      generadoPor: { nombreCompleto: usuario.nombreCompleto, rol: usuario.rol },
      reporte,
    });
  }

  private async registrar(evento: Parameters<RegistroHistorial['registrar']>[0]): Promise<void> {
    const espera = this.deps.esperaMaximaRegistroMs ?? ESPERA_POR_OMISION_MS;
    let temporizador: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.deps.historial.registrar(evento),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(
            () => rechazar(new Error('El historial no respondió a tiempo')),
            espera,
          );
        }),
      ]);
    } catch (error) {
      throw new AuditoriaNoDisponibleError({ cause: error });
    } finally {
      clearTimeout(temporizador);
    }
  }
}
