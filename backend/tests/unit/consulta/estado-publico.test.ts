// T039 — Estado y área actual en lenguaje del administrado (005, research D6; H3-E1, E2, E8, E9).
// Precedencia ARCHIVADO > RESPONDIDO > EN_TRAMITE > RECIBIDO; el estado se calcula, no se guarda.
import {
  areaActualId,
  calcularEstado,
} from '../../../src/modules/consulta/domain/estado-publico.js';
import { NOMBRES_DE_ESTADO } from '../../../src/modules/consulta/domain/textos-publicos.js';
import type {
  HechosDeArchivo,
  HechosDeDerivacion,
  HechosDeRespuesta,
} from '../../../src/modules/consulta/domain/seguimiento-publico.port.js';

const MESA = 'area-mesa';
const SECRETARIA = 'area-secretaria';
const DIRECCION = 'area-direccion';
const d = (n: number) => new Date(`2026-12-0${n}T15:00:00.000Z`);

const derivacion = (extra: Partial<HechosDeDerivacion> = {}): HechosDeDerivacion => ({
  areaDestinoId: SECRETARIA,
  finalidad: 'ATENCION',
  esDevolucion: false,
  creadaEn: d(2),
  recibidaEn: null,
  vigente: true,
  ...extra,
});
const respuesta: HechosDeRespuesta = {
  id: 'r1',
  areaId: SECRETARIA,
  areaNombre: 'Secretaría Académica',
  registradaEn: d(5),
};
const archivo: HechosDeArchivo = { archivadoEn: d(7), areaId: SECRETARIA };

describe('calcularEstado (precedencia)', () => {
  test('sin derivaciones, respuestas ni archivo: RECIBIDO', () => {
    expect(calcularEstado({ derivaciones: [], respuestas: [], archivo: null })).toBe('RECIBIDO');
  });
  test('con una derivación (vigente o no): EN_TRAMITE', () => {
    expect(calcularEstado({ derivaciones: [derivacion()], respuestas: [], archivo: null })).toBe(
      'EN_TRAMITE',
    );
    expect(
      calcularEstado({
        derivaciones: [derivacion({ vigente: false })],
        respuestas: [],
        archivo: null,
      }),
    ).toBe('EN_TRAMITE');
  });
  test('con una respuesta: RESPONDIDO, aunque después se derive o devuelva', () => {
    expect(
      calcularEstado({
        derivaciones: [derivacion(), derivacion({ esDevolucion: true, creadaEn: d(6) })],
        respuestas: [respuesta],
        archivo: null,
      }),
    ).toBe('RESPONDIDO');
  });
  test('con archivo: ARCHIVADO, con o sin respuestas y con o sin derivaciones', () => {
    expect(calcularEstado({ derivaciones: [derivacion()], respuestas: [respuesta], archivo })).toBe(
      'ARCHIVADO',
    );
    expect(calcularEstado({ derivaciones: [], respuestas: [], archivo })).toBe('ARCHIVADO');
  });
  test('los nombres de los estados están centralizados en los textos públicos', () => {
    expect(NOMBRES_DE_ESTADO).toEqual({
      RECIBIDO: 'Recibido',
      EN_TRAMITE: 'En trámite',
      RESPONDIDO: 'Respondido',
      ARCHIVADO: 'Archivado',
    });
  });
});

describe('areaActualId', () => {
  test('sin derivaciones: Mesa de Partes (null)', () => {
    expect(areaActualId([])).toBeNull();
  });
  test('el área con atención vigente', () => {
    expect(areaActualId([derivacion()])).toBe(SECRETARIA);
  });
  test('con atención y conocimiento vigentes, gana la de atención', () => {
    expect(
      areaActualId([
        derivacion({ areaDestinoId: DIRECCION, finalidad: 'CONOCIMIENTO', creadaEn: d(3) }),
        derivacion({ areaDestinoId: SECRETARIA, creadaEn: d(2) }),
      ]),
    ).toBe(SECRETARIA);
  });
  test('sin atención vigente: la derivación vigente más reciente', () => {
    expect(
      areaActualId([
        derivacion({ areaDestinoId: DIRECCION, finalidad: 'CONOCIMIENTO', creadaEn: d(3) }),
        derivacion({ areaDestinoId: SECRETARIA, finalidad: 'CONOCIMIENTO', creadaEn: d(4) }),
        derivacion({ areaDestinoId: MESA, vigente: false, creadaEn: d(6) }),
      ]),
    ).toBe(SECRETARIA);
  });
  test('devuelto a Mesa de Partes: la derivación de devolución vigente apunta a Mesa de Partes', () => {
    expect(
      areaActualId([
        derivacion({ vigente: false }),
        derivacion({ areaDestinoId: MESA, esDevolucion: true, creadaEn: d(4) }),
      ]),
    ).toBe(MESA);
  });
  test('ninguna vigente (todas cerradas): Mesa de Partes (null)', () => {
    expect(areaActualId([derivacion({ vigente: false })])).toBeNull();
  });
  test('es determinista: dos vigentes del mismo instante se desempatan por el id del área', () => {
    const a = derivacion({ areaDestinoId: 'b', finalidad: 'CONOCIMIENTO' });
    const b = derivacion({ areaDestinoId: 'a', finalidad: 'CONOCIMIENTO' });
    expect(areaActualId([a, b])).toBe(areaActualId([b, a]));
  });
});
