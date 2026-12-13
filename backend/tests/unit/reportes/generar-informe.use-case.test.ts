// T087 (OBLIGATORIA, E; sin Docker) — Caso de uso «generar informe» con piezas falsas que registran sus
// llamadas (007, ADR-022, FR-017, FR-020, FR-021): el orden es conteos → registrar → generar; el evento
// lleva la acción, la entidad REPORTE sin id, el actor de la sesión y el detalle de data-model §6; con el
// historial caído se lanza AuditoriaNoDisponibleError y el generador NO se llama ni una vez; quien no es
// Operador queda denegado sin conteos, sin evento y sin generador.
import { GenerarInformeUseCase } from '../../../src/modules/reportes/application/generar-informe.use-case.js';
import type { Alcance } from '../../../src/modules/reportes/domain/alcance-tipos.js';
import type { ConteoPorHechos } from '../../../src/modules/reportes/domain/estado-reporte.js';
import type { DatosDelInforme } from '../../../src/modules/reportes/domain/informe-lineas.js';
import { crearPeriodo, type Periodo } from '../../../src/modules/reportes/domain/periodo.js';
import type {
  EventoDeReporte,
  GeneradorInformeReporte,
  LecturaDeConteos,
  NombresDeAreas,
  RegistroHistorial,
} from '../../../src/modules/reportes/domain/puertos.js';
import {
  AccesoDenegadoError,
  AuditoriaNoDisponibleError,
  NoEncontradoError,
} from '../../../src/shared/errores.js';

const AHORA = new Date('2026-12-12T15:30:00.000Z');
const AREA_OPERADOR = '0193a5c2-0000-7000-8000-00000000000a';
const AREA_EXISTENTE = '0193a5c2-0000-7000-8000-00000000000b';
const PDF = Buffer.from('%PDF-1.7 falso');

const bitacora: string[] = [];

class LecturaFalsa implements LecturaDeConteos {
  readonly llamadas: Array<{ periodo: Periodo; alcance: Alcance }> = [];
  async contarPorHechos(periodo: Periodo, alcance: Alcance): Promise<ConteoPorHechos[]> {
    bitacora.push('conteos');
    this.llamadas.push({ periodo, alcance });
    return [
      { archivado: false, conRespuesta: false, conDerivacion: false, cantidad: 2 },
      { archivado: true, conRespuesta: true, conDerivacion: true, cantidad: 3 },
    ];
  }
}

class HistorialFalso implements RegistroHistorial {
  readonly eventos: EventoDeReporte[] = [];
  constructor(private readonly falla: (() => Promise<never>) | null = null) {}
  async registrar(evento: EventoDeReporte): Promise<void> {
    bitacora.push('registrar');
    this.eventos.push(evento);
    if (this.falla) await this.falla();
  }
}

class GeneradorEspia implements GeneradorInformeReporte {
  readonly llamadas: DatosDelInforme[] = [];
  async generar(datos: DatosDelInforme): Promise<Buffer> {
    bitacora.push('generar');
    this.llamadas.push(datos);
    return PDF;
  }
}

const areas: NombresDeAreas = {
  nombreDe: async (id) => (id === AREA_EXISTENTE ? 'Secretaría Académica' : null),
};

const operador = {
  id: '0193a5c2-0000-7000-8000-000000000001',
  nombreUsuario: 'operador.uno',
  nombreCompleto: 'Ana Quispe Huamán',
  rol: 'OPERADOR_MESA_PARTES',
  areaId: AREA_OPERADOR,
  areaNombre: 'Mesa de Partes',
};

function armar(historial: RegistroHistorial = new HistorialFalso(), esperaMs?: number) {
  const lectura = new LecturaFalsa();
  const generador = new GeneradorEspia();
  const caso = new GenerarInformeUseCase({
    lectura,
    reloj: { ahora: () => AHORA },
    areas,
    historial,
    generador,
    institucion: 'IES Público Manuel Antonio Hierro Pozo',
    ...(esperaMs === undefined ? {} : { esperaMaximaRegistroMs: esperaMs }),
  });
  return { caso, lectura, generador, historial };
}

const entrada = (cambios: Record<string, unknown> = {}) => ({
  usuario: operador,
  periodo: crearPeriodo('MES', '2026-12'),
  filtros: { estado: null, areaId: null } as { estado: null | 'ARCHIVADO'; areaId: string | null },
  ...cambios,
});

beforeEach(() => {
  bitacora.length = 0;
});

describe('GenerarInformeUseCase', () => {
  test('(1) el orden de llamadas es conteos → registrar → generar y entrega el PDF', async () => {
    const { caso } = armar();
    const pdf = await caso.ejecutar(entrada());
    expect(bitacora).toEqual(['conteos', 'registrar', 'generar']);
    expect(pdf).toBe(PDF);
  });

  test('(2) el evento lleva la acción, la entidad REPORTE sin id, el actor de la sesión y el detalle', async () => {
    const historial = new HistorialFalso();
    const { caso } = armar(historial);
    await caso.ejecutar(entrada({ filtros: { estado: 'ARCHIVADO', areaId: AREA_EXISTENTE } }));
    expect(historial.eventos).toHaveLength(1);
    const e = historial.eventos[0]!;
    expect(e.accion).toBe('REPORTE_EXPEDIENTES_GENERADO');
    expect(e.entidad.tipo).toBe('REPORTE');
    expect(e.entidad).not.toHaveProperty('id');
    expect(e.entidad.etiqueta).toBe('Reporte de expedientes MES 2026-12');
    expect(e.actor).toEqual({
      tipo: 'USUARIO',
      id: operador.id,
      nombreUsuario: 'operador.uno',
      rol: 'OPERADOR_MESA_PARTES',
      areaId: AREA_OPERADOR,
      areaNombre: 'Mesa de Partes',
    });
    expect(e.detalle).toEqual({
      periodo: 'MES',
      valor: '2026-12',
      estado: 'ARCHIVADO',
      areaId: AREA_EXISTENTE,
      formato: 'PDF',
      generadoEn: AHORA.toISOString(),
    });
  });

  test('el generador recibe los datos del informe: institución, quién lo generó y el reporte', async () => {
    const { caso, generador } = armar();
    await caso.ejecutar(entrada());
    expect(generador.llamadas).toHaveLength(1);
    const d = generador.llamadas[0]!;
    expect(d.institucion).toBe('IES Público Manuel Antonio Hierro Pozo');
    expect(d.generadoPor).toEqual({
      nombreCompleto: 'Ana Quispe Huamán',
      rol: 'OPERADOR_MESA_PARTES',
    });
    expect(d.reporte.total).toBe(5);
    expect(d.reporte.generadoEn).toEqual(AHORA);
  });

  test('(3) historial caído: AuditoriaNoDisponibleError y el generador NO fue llamado ninguna vez', async () => {
    const historial = new HistorialFalso(async () => {
      throw new Error('historial caído');
    });
    const { caso, generador } = armar(historial);
    await expect(caso.ejecutar(entrada())).rejects.toBeInstanceOf(AuditoriaNoDisponibleError);
    expect(generador.llamadas).toHaveLength(0);
    expect(bitacora).toEqual(['conteos', 'registrar']);
  });

  test('(3b) historial que no responde (tiempo agotado): también AuditoriaNoDisponibleError y sin PDF', async () => {
    const historial = new HistorialFalso(() => new Promise<never>(() => undefined));
    const { caso, generador } = armar(historial, 25);
    await expect(caso.ejecutar(entrada())).rejects.toBeInstanceOf(AuditoriaNoDisponibleError);
    expect(generador.llamadas).toHaveLength(0);
  });

  test.each(['USUARIO_AREA', 'DIRECCION_GENERAL', 'ADMINISTRADOR_SISTEMA', 'ROL_DESCONOCIDO'])(
    '(4) %s no es Operador: denegado sin conteos, sin evento y sin generador',
    async (rol) => {
      const historial = new HistorialFalso();
      const { caso, lectura, generador } = armar(historial);
      await expect(
        caso.ejecutar(entrada({ usuario: { ...operador, rol } })),
      ).rejects.toBeInstanceOf(AccesoDenegadoError);
      expect(lectura.llamadas).toHaveLength(0);
      expect(historial.eventos).toHaveLength(0);
      expect(generador.llamadas).toHaveLength(0);
      expect(bitacora).toEqual([]);
    },
  );

  test('un área inexistente pedida por el Operador es 404 y no deja evento ni PDF', async () => {
    const historial = new HistorialFalso();
    const { caso, generador } = armar(historial);
    await expect(
      caso.ejecutar(
        entrada({ filtros: { estado: null, areaId: '0193a5c2-0000-7000-8000-0000000000ff' } }),
      ),
    ).rejects.toBeInstanceOf(NoEncontradoError);
    expect(historial.eventos).toHaveLength(0);
    expect(generador.llamadas).toHaveLength(0);
  });

  test('el informe del Operador sin filtro de área cuenta todo el sistema', async () => {
    const { caso, lectura } = armar();
    await caso.ejecutar(entrada());
    expect(lectura.llamadas[0]!.alcance).toEqual({ tipo: 'GLOBAL' });
  });
});
