// T019 — Caso de uso «consultar reporte» con un `LecturaDeConteos` falso y un `Reloj` falso (007;
// FR-007, FR-014; aprobación F): devuelve el Reporte con `generadoEn` del reloj, `periodo`, `alcance` y
// `filtros` como ecos de la entrada, el aviso de estado actual, y el filtro `estado` solo de
// presentación (la respuesta trae siempre los 4 estados y el total). No importa de otros módulos.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConsultarReporteUseCase } from '../../../src/modules/reportes/application/consultar-reporte.use-case.js';
import type { Alcance } from '../../../src/modules/reportes/domain/alcance-tipos.js';
import type { ConteoPorHechos } from '../../../src/modules/reportes/domain/estado-reporte.js';
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import type {
  LecturaDeConteos,
  NombresDeAreas,
} from '../../../src/modules/reportes/domain/puertos.js';
import { AVISO_ESTADO_ACTUAL } from '../../../src/modules/reportes/domain/reporte.js';
import { NoEncontradoError } from '../../../src/shared/errores.js';
import type { Reloj } from '../../../src/shared/reloj.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const AHORA = new Date('2026-12-12T15:30:00.000Z');
const reloj: Reloj = { ahora: () => AHORA };

class LecturaFalsa implements LecturaDeConteos {
  readonly llamadas: Array<{ periodo: ReturnType<typeof crearPeriodo>; alcance: Alcance }> = [];
  constructor(private readonly filas: ConteoPorHechos[] | Error) {}
  async contarPorHechos(periodo: ReturnType<typeof crearPeriodo>, alcance: Alcance) {
    this.llamadas.push({ periodo, alcance });
    if (this.filas instanceof Error) throw this.filas;
    return this.filas;
  }
}

const AREA_EXISTENTE = 'a1b2c3d4-0000-4000-8000-000000000001';
const AREA_INEXISTENTE = 'a1b2c3d4-0000-4000-8000-0000000000ff';

/** Puerto de áreas falso: una desactivada también devuelve su nombre; una inexistente, null. */
class AreasFalsas implements NombresDeAreas {
  readonly consultadas: string[] = [];
  async nombreDe(areaId: string) {
    this.consultadas.push(areaId);
    return areaId === AREA_EXISTENTE ? 'Oficina de Trámite Documentario' : null;
  }
}
const areas = new AreasFalsas();

const FILAS: ConteoPorHechos[] = [
  { archivado: false, conRespuesta: false, conDerivacion: false, cantidad: 2 }, // RECIBIDO
  { archivado: false, conRespuesta: false, conDerivacion: true, cantidad: 3 }, // EN_TRAMITE
  { archivado: false, conRespuesta: true, conDerivacion: true, cantidad: 4 }, // RESPONDIDO
  { archivado: true, conRespuesta: true, conDerivacion: true, cantidad: 5 }, // ARCHIVADO
];

const periodo = crearPeriodo('MES', '2026-12');
const GLOBAL: Alcance = { tipo: 'GLOBAL' };
const entrada = (extra: Partial<Parameters<ConsultarReporteUseCase['ejecutar']>[0]> = {}) => ({
  periodo,
  alcance: GLOBAL,
  filtros: { estado: null, areaId: null },
  ...extra,
});

describe('ConsultarReporteUseCase', () => {
  test('arma los conteos desde los hechos: total, los cuatro estados y pendientes', async () => {
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa(FILAS),
      reloj,
      areas,
    }).ejecutar(entrada());
    expect(r.total).toBe(14);
    expect(r.porEstado).toEqual({ RECIBIDO: 2, EN_TRAMITE: 3, RESPONDIDO: 4, ARCHIVADO: 5 });
    expect(r.pendientes).toBe(5);
  });

  test('`generadoEn` sale del reloj inyectado', async () => {
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa(FILAS),
      reloj,
      areas,
    }).ejecutar(entrada());
    expect(r.generadoEn).toEqual(AHORA);
  });

  test('`periodo`, `alcance` y `filtros` son ecos de la entrada', async () => {
    const alcance: Alcance = { tipo: 'AREA', areaId: AREA_EXISTENTE };
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa(FILAS),
      reloj,
      areas,
    }).ejecutar(
      entrada({
        alcance,
        filtros: { estado: 'EN_TRAMITE', areaId: AREA_EXISTENTE },
      }),
    );
    expect(r.periodo).toEqual(periodo);
    expect(r.alcance).toEqual({ ...alcance, areaNombre: 'Oficina de Trámite Documentario' });
    expect(r.filtros).toEqual({ estado: 'EN_TRAMITE', areaId: AREA_EXISTENTE });
  });

  test('trae siempre el aviso de estado actual (FR-007)', async () => {
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa([]),
      reloj,
      areas,
    }).ejecutar(entrada());
    expect(r.avisoEstadoActual).toBe(AVISO_ESTADO_ACTUAL);
    expect(AVISO_ESTADO_ACTUAL).toMatch(/actuales/);
    expect(AVISO_ESTADO_ACTUAL).toMatch(/fecha de ingreso/);
  });

  test('pasa a la lectura el periodo y el alcance recibidos, en una sola llamada (una instantánea)', async () => {
    const lectura = new LecturaFalsa(FILAS);
    const alcance: Alcance = { tipo: 'AREA', areaId: 'a1b2c3d4-0000-4000-8000-000000000002' };
    await new ConsultarReporteUseCase({ lectura, reloj, areas }).ejecutar(entrada({ alcance }));
    expect(lectura.llamadas).toEqual([{ periodo, alcance }]);
  });

  describe('el área del alcance (T030, ADR-021)', () => {
    test('el alcance global no consulta nombres de áreas ni trae `areaNombre`', async () => {
      const consultadas = new AreasFalsas();
      const r = await new ConsultarReporteUseCase({
        lectura: new LecturaFalsa(FILAS),
        reloj,
        areas: consultadas,
      }).ejecutar(entrada());
      expect(r.alcance).toEqual({ tipo: 'GLOBAL' });
      expect(consultadas.consultadas).toEqual([]);
    });

    test('el área filtrada por el Operador que no existe → 404 AREA_NO_ENCONTRADA, sin leer la base', async () => {
      const lectura = new LecturaFalsa(FILAS);
      const caso = new ConsultarReporteUseCase({ lectura, reloj, areas });
      const intento = caso.ejecutar(
        entrada({
          alcance: { tipo: 'AREA', areaId: AREA_INEXISTENTE },
          filtros: { estado: null, areaId: AREA_INEXISTENTE },
        }),
      );
      await expect(intento).rejects.toBeInstanceOf(NoEncontradoError);
      await expect(intento).rejects.toMatchObject({ codigo: 'AREA_NO_ENCONTRADA' });
      expect(lectura.llamadas).toEqual([]);
    });

    test('un área desactivada se acepta: el puerto devuelve su nombre y el reporte se arma', async () => {
      // El puerto no distingue activas de desactivadas: «una desactivada SÍ devuelve su nombre».
      const r = await new ConsultarReporteUseCase({
        lectura: new LecturaFalsa([]),
        reloj,
        areas,
      }).ejecutar(
        entrada({
          alcance: { tipo: 'AREA', areaId: AREA_EXISTENTE },
          filtros: { estado: null, areaId: AREA_EXISTENTE },
        }),
      );
      expect(r.total).toBe(0);
    });

    test('el área de la sesión (sin filtro) no da 404: se cuenta aunque su nombre no se pueda leer', async () => {
      const r = await new ConsultarReporteUseCase({
        lectura: new LecturaFalsa(FILAS),
        reloj,
        areas,
      }).ejecutar(
        entrada({
          alcance: { tipo: 'AREA', areaId: AREA_INEXISTENTE },
          filtros: { estado: null, areaId: null },
        }),
      );
      expect(r.total).toBe(14);
      expect(r.alcance).toEqual({ tipo: 'AREA', areaId: AREA_INEXISTENTE, areaNombre: null });
    });
  });

  describe('el filtro `estado` es solo de presentación (aprobación F)', () => {
    test.each(['RECIBIDO', 'EN_TRAMITE', 'RESPONDIDO', 'ARCHIVADO'] as const)(
      'con estado=%s la respuesta sigue trayendo los 4 estados y el total, y lo destaca',
      async (estado) => {
        const lectura = new LecturaFalsa(FILAS);
        const r = await new ConsultarReporteUseCase({ lectura, reloj, areas }).ejecutar(
          entrada({ filtros: { estado, areaId: null } }),
        );
        expect(r.porEstado).toEqual({ RECIBIDO: 2, EN_TRAMITE: 3, RESPONDIDO: 4, ARCHIVADO: 5 });
        expect(r.total).toBe(14);
        expect(r.estadoDestacado).toBe(estado);
        expect(r.filtros.estado).toBe(estado);
        // La consulta a la base no cambia con el estado: nada se oculta en el servidor.
        expect(lectura.llamadas).toEqual([{ periodo, alcance: GLOBAL }]);
      },
    );

    test('sin estado no hay destacado', async () => {
      const r = await new ConsultarReporteUseCase({
        lectura: new LecturaFalsa(FILAS),
        reloj,
        areas,
      }).ejecutar(entrada());
      expect(r.estadoDestacado).toBeNull();
      expect(r.filtros.estado).toBeNull();
    });
  });

  test('un periodo sin expedientes da ceros y no es un error (FR-014)', async () => {
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa([]),
      reloj,
      areas,
    }).ejecutar(entrada());
    expect(r.total).toBe(0);
    expect(r.porEstado).toEqual({ RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 });
    expect(r.pendientes).toBe(0);
  });

  test('el invariante se cumple en toda respuesta (SC-001)', async () => {
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa(FILAS),
      reloj,
      areas,
    }).ejecutar(entrada());
    const { RECIBIDO, EN_TRAMITE, RESPONDIDO, ARCHIVADO } = r.porEstado;
    expect(RECIBIDO + EN_TRAMITE + RESPONDIDO + ARCHIVADO).toBe(r.total);
  });

  test('si la lectura falla, el error se propaga y no se entrega un número engañoso', async () => {
    await expect(
      new ConsultarReporteUseCase({
        lectura: new LecturaFalsa(new Error('base caída')),
        reloj,
        areas,
      }).ejecutar(entrada()),
    ).rejects.toThrow('base caída');
  });

  test('la respuesta no trae «atendidos» ni datos de un expediente (FR-006, FR-013)', async () => {
    const r = await new ConsultarReporteUseCase({
      lectura: new LecturaFalsa(FILAS),
      reloj,
      areas,
    }).ejecutar(entrada());
    const texto = JSON.stringify(r).toLowerCase();
    expect(texto).not.toContain('atendid');
    expect(Object.keys(r).sort()).toEqual(
      [
        'alcance',
        'avisoEstadoActual',
        'estadoDestacado',
        'filtros',
        'generadoEn',
        'pendientes',
        'periodo',
        'porEstado',
        'total',
      ].sort(),
    );
  });
});

describe('independencia: reportes no importa de otros módulos (FR-022)', () => {
  const RAIZ = path.resolve(AQUI, '../../../src/modules/reportes');
  const archivos = (carpeta: string): string[] =>
    readdirSync(carpeta, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory()
        ? archivos(path.join(carpeta, d.name))
        : d.name.endsWith('.ts')
          ? [path.join(carpeta, d.name)]
          : [],
    );

  test('ningún archivo del módulo importa de otro módulo', () => {
    const infractores = archivos(RAIZ).filter(
      (f) =>
        /from\s+['"][^'"]*\/modules\/(?!reportes\b)/.test(readFileSync(f, 'utf8')) ||
        /from\s+['"](?:\.\.\/){2,}(?!shared\/)[a-z]+\/index\.js['"]/.test(readFileSync(f, 'utf8')),
    );
    expect(infractores.map((f) => path.relative(RAIZ, f))).toEqual([]);
  });

  test('los casos de uso solo ven puertos del dominio', () => {
    const fuente = readFileSync(
      path.join(RAIZ, 'application/consultar-reporte.use-case.ts'),
      'utf8',
    );
    expect(fuente).not.toMatch(/from\s+['"]pg['"]/);
    expect(fuente).not.toMatch(/infrastructure|presentation/);
  });
});
