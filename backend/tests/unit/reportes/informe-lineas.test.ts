// T058 — Líneas del informe PDF (007, FR-017, FR-018; data-model › DatosDelInforme): institución, quién
// lo generó, fecha y hora de Lima, periodo, alcance, filtros, total, los cuatro estados y pendientes, el
// aviso de estado actual y la leyenda de no firmado. Nada de ningún expediente ni del administrado (FR-013).
import { crearPeriodo } from '../../../src/modules/reportes/domain/periodo.js';
import {
  LEYENDA_NO_FIRMADO,
  lineasDelInforme,
  type DatosDelInforme,
} from '../../../src/modules/reportes/domain/informe-lineas.js';
import { AVISO_ESTADO_ACTUAL, type Reporte } from '../../../src/modules/reportes/domain/reporte.js';

const AREA = '0193a5c2-0000-7000-8000-00000000000a';

const reporte = (cambios: Partial<Reporte> = {}): Reporte => ({
  periodo: crearPeriodo('MES', '2026-12'),
  alcance: { tipo: 'GLOBAL' },
  filtros: { estado: null, areaId: null },
  estadoDestacado: null,
  total: 14,
  porEstado: { RECIBIDO: 2, EN_TRAMITE: 3, RESPONDIDO: 4, ARCHIVADO: 5 },
  pendientes: 5,
  generadoEn: new Date('2026-12-12T15:30:45.000Z'), // 10:30:45 en Lima
  avisoEstadoActual: AVISO_ESTADO_ACTUAL,
  ...cambios,
});

const datos = (cambios: Partial<DatosDelInforme> = {}): DatosDelInforme => ({
  institucion: 'IES Público Manuel Antonio Hierro Pozo',
  generadoPor: { nombreCompleto: 'Ana Quispe Huamán', rol: 'OPERADOR_MESA_PARTES' },
  reporte: reporte(),
  ...cambios,
});

const texto = (d: DatosDelInforme) =>
  lineasDelInforme(d)
    .map((l) => l.texto)
    .join('\n');

describe('lineasDelInforme', () => {
  test('lleva institución, quién lo generó, y la fecha y hora de Lima', () => {
    const t = texto(datos());
    expect(t).toContain('IES Público Manuel Antonio Hierro Pozo');
    expect(t).toContain('Ana Quispe Huamán');
    expect(t).toContain('Operador de Mesa de Partes');
    expect(t).toContain('12/12/2026 10:30:45');
  });

  test('lleva el periodo, el alcance y los filtros aplicados', () => {
    const global = texto(datos());
    expect(global).toMatch(/Periodo: Mes 2026-12/);
    expect(global).toMatch(/Alcance: Todo el sistema/);
    expect(global).toMatch(/Estado destacado: Todos/);

    const conFiltros = texto(
      datos({
        reporte: reporte({
          alcance: { tipo: 'AREA', areaId: AREA, areaNombre: 'Secretaría Académica' },
          filtros: { estado: 'ARCHIVADO', areaId: AREA },
          estadoDestacado: 'ARCHIVADO',
        }),
      }),
    );
    expect(conFiltros).toMatch(/Alcance: Secretaría Académica/);
    expect(conFiltros).toMatch(/Estado destacado: Archivado/);
    expect(conFiltros).toContain('Secretaría Académica');
  });

  test('lleva el total, los cuatro estados y los pendientes', () => {
    const t = texto(datos());
    expect(t).toMatch(/Total: 14/);
    expect(t).toMatch(/Recibido: 2/);
    expect(t).toMatch(/En trámite: 3/);
    expect(t).toMatch(/Respondido: 4/);
    expect(t).toMatch(/Archivado: 5/);
    expect(t).toMatch(/Pendientes: 5/);
  });

  test('con cero expedientes imprime ceros, no falla (FR-014)', () => {
    const t = texto(
      datos({
        reporte: reporte({
          total: 0,
          porEstado: { RECIBIDO: 0, EN_TRAMITE: 0, RESPONDIDO: 0, ARCHIVADO: 0 },
          pendientes: 0,
        }),
      }),
    );
    expect(t).toMatch(/Total: 0/);
    expect(t).toMatch(/Pendientes: 0/);
  });

  test('lleva el aviso de estado actual y la leyenda de que NO es un documento firmado digitalmente', () => {
    const t = texto(datos());
    expect(t).toContain(AVISO_ESTADO_ACTUAL);
    expect(LEYENDA_NO_FIRMADO).toMatch(/no es un documento firmado digitalmente/i);
    expect(t).toContain(LEYENDA_NO_FIRMADO);
  });

  test('no contiene datos de ningún expediente ni del administrado, y no inventa «atendidos» (FR-006, FR-013)', () => {
    const t = texto(datos()).toLowerCase();
    for (const prohibido of ['exp-', 'dni', 'correo', 'apellidos', 'clave', 'atendid']) {
      expect(t).not.toContain(prohibido);
    }
  });

  test('cada línea tiene texto y un estilo conocido', () => {
    for (const l of lineasDelInforme(datos())) {
      expect(l.texto.length).toBeGreaterThan(0);
      expect(['titulo', 'seccion', 'normal', 'destacado']).toContain(l.estilo);
    }
  });
});
