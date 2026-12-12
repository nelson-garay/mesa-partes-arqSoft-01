// T008 — OBLIGATORIA (aprobación A, ADR-018): la matriz de las 8 combinaciones de hechos contra
// `calcularEstado` de la consulta pública. Esta prueba, fuera de `src/`, es el único lugar que importa
// de `consulta`: si `estadoDesdeHechos` y `calcularEstado` se contradicen en cualquier combinación, el
// reporte y lo que ve el ciudadano dicen cosas distintas (riesgo principal de ADR-018).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calcularEstado } from '../../../src/modules/consulta/domain/estado-publico.js';
import type {
  HechosDeArchivo,
  HechosDeDerivacion,
  HechosDeRespuesta,
} from '../../../src/modules/consulta/domain/seguimiento-publico.port.js';
import { NOMBRES_DE_ESTADO } from '../../../src/modules/consulta/domain/textos-publicos.js';
import {
  ESTADOS_DEL_REPORTE,
  NOMBRES_DE_ESTADO_REPORTE,
  esPendiente,
  estadoDesdeHechos,
  type HechosDelExpediente,
} from '../../../src/modules/reportes/domain/estado-reporte.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

/** Los tres hechos como los arma la consulta pública a partir de sus filas reales. */
const derivacion: HechosDeDerivacion = {
  areaDestinoId: 'area-1',
  finalidad: 'ATENCION',
  esDevolucion: false,
  creadaEn: new Date('2026-12-02T15:00:00.000Z'),
  recibidaEn: null,
  vigente: true,
};
const respuesta: HechosDeRespuesta = {
  id: 'r1',
  areaId: 'area-1',
  areaNombre: 'Secretaría Académica',
  registradaEn: new Date('2026-12-05T15:00:00.000Z'),
};
const archivo: HechosDeArchivo = {
  archivadoEn: new Date('2026-12-07T15:00:00.000Z'),
  areaId: null,
};

const estadoDeLaConsulta = (h: HechosDelExpediente) =>
  calcularEstado({
    derivaciones: h.conDerivacion ? [derivacion] : [],
    respuestas: h.conRespuesta ? [respuesta] : [],
    archivo: h.archivado ? archivo : null,
  });

/** Las 8 combinaciones, con su estado esperado escrito a mano (no derivado del código probado). */
const MATRIZ: Array<[HechosDelExpediente, string, string]> = [
  // [hechos, estado esperado, descripción]
  [{ archivado: false, conRespuesta: false, conDerivacion: false }, 'RECIBIDO', 'recién ingresado'],
  [
    { archivado: false, conRespuesta: false, conDerivacion: true },
    'EN_TRAMITE',
    'derivado, sin respuesta',
  ],
  [
    { archivado: false, conRespuesta: true, conDerivacion: false },
    'RESPONDIDO',
    'respuesta sin derivación',
  ],
  [
    { archivado: false, conRespuesta: true, conDerivacion: true },
    'RESPONDIDO',
    'derivado y respondido',
  ],
  [
    { archivado: true, conRespuesta: false, conDerivacion: false },
    'ARCHIVADO',
    'archivado sin derivación (Mesa de Partes archiva lo que ingresó)',
  ],
  [
    { archivado: true, conRespuesta: false, conDerivacion: true },
    'ARCHIVADO',
    'derivado y archivado sin respuesta',
  ],
  [
    { archivado: true, conRespuesta: true, conDerivacion: false },
    'ARCHIVADO',
    'respondido y archivado, sin derivación',
  ],
  [
    { archivado: true, conRespuesta: true, conDerivacion: true },
    'ARCHIVADO',
    'respondido y luego archivado (el archivo manda)',
  ],
];

describe('matriz de las 8 combinaciones: estadoDesdeHechos ≡ calcularEstado', () => {
  test('hay exactamente 8 combinaciones y todas son distintas', () => {
    expect(MATRIZ).toHaveLength(8);
    const claves = new Set(
      MATRIZ.map(([h]) => `${h.archivado}|${h.conRespuesta}|${h.conDerivacion}`),
    );
    expect(claves.size).toBe(8);
  });

  test.each(MATRIZ)('%j → %s (%s): reportes y consulta coinciden', (hechos, esperado) => {
    expect(estadoDesdeHechos(hechos)).toBe(esperado);
    expect(estadoDeLaConsulta(hechos)).toBe(esperado);
    expect(estadoDesdeHechos(hechos)).toBe(estadoDeLaConsulta(hechos));
  });

  test('recorriendo las 8 por bucle (sin tabla escrita a mano) tampoco hay ninguna discrepancia', () => {
    const bool = [false, true];
    let comparadas = 0;
    for (const archivado of bool) {
      for (const conRespuesta of bool) {
        for (const conDerivacion of bool) {
          const h = { archivado, conRespuesta, conDerivacion };
          expect(estadoDesdeHechos(h)).toBe(estadoDeLaConsulta(h));
          comparadas += 1;
        }
      }
    }
    expect(comparadas).toBe(8);
  });

  test('«respondido y luego archivado» cuenta como ARCHIVADO', () => {
    expect(estadoDesdeHechos({ archivado: true, conRespuesta: true, conDerivacion: true })).toBe(
      'ARCHIVADO',
    );
  });

  test('«archivado sin derivación» cuenta como ARCHIVADO', () => {
    expect(estadoDesdeHechos({ archivado: true, conRespuesta: false, conDerivacion: false })).toBe(
      'ARCHIVADO',
    );
  });

  test('una devolución cuenta como derivación (cualquier fila de derivación)', () => {
    // `calcularEstado` solo mira si hay derivaciones, vigentes o no, devoluciones incluidas.
    const devolucion: HechosDeDerivacion = { ...derivacion, esDevolucion: true, vigente: false };
    expect(calcularEstado({ derivaciones: [devolucion], respuestas: [], archivo: null })).toBe(
      'EN_TRAMITE',
    );
    expect(estadoDesdeHechos({ archivado: false, conRespuesta: false, conDerivacion: true })).toBe(
      'EN_TRAMITE',
    );
  });
});

describe('los nombres y el conjunto de estados coinciden con los de la consulta pública', () => {
  test('mismos cuatro estados, en el mismo orden de presentación', () => {
    expect([...ESTADOS_DEL_REPORTE]).toEqual(['RECIBIDO', 'EN_TRAMITE', 'RESPONDIDO', 'ARCHIVADO']);
    expect(Object.keys(NOMBRES_DE_ESTADO)).toEqual([...ESTADOS_DEL_REPORTE]);
  });

  test('mismos nombres que ve el ciudadano', () => {
    expect(NOMBRES_DE_ESTADO_REPORTE).toEqual(NOMBRES_DE_ESTADO);
  });
});

describe('pendientes: solo una agrupación de RECIBIDO y EN_TRAMITE (FR-005)', () => {
  test.each([
    ['RECIBIDO', true],
    ['EN_TRAMITE', true],
    ['RESPONDIDO', false],
    ['ARCHIVADO', false],
  ] as const)('%s → pendiente: %s', (estado, pendiente) => {
    expect(esPendiente(estado)).toBe(pendiente);
  });

  test('los pendientes son exactamente las filas con «Pendientes: sí» de data-model §2', () => {
    for (const [hechos, estado] of MATRIZ) {
      const esperado = estado === 'RECIBIDO' || estado === 'EN_TRAMITE';
      expect(esPendiente(estadoDesdeHechos(hechos))).toBe(esperado);
    }
  });
});

describe('independencia: el dominio de reportes no importa de consulta (FR-022)', () => {
  test('estado-reporte.ts no contiene ninguna importación de otro módulo', () => {
    const fuente = readFileSync(
      path.resolve(AQUI, '../../../src/modules/reportes/domain/estado-reporte.ts'),
      'utf8',
    );
    expect(fuente).not.toMatch(/from\s+['"][^'"]*modules\/(?!reportes)/);
    expect(fuente).not.toMatch(/from\s+['"][^'"]*consulta/);
  });
});
