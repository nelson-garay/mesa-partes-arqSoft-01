// T039 — Recorrido en lenguaje del administrado (005, research D6; H3-E1, E2, E8, E9): textos
// «Recibido en Mesa de Partes», «Enviado a…», «Enviado a… para su conocimiento», «Recibido en…»,
// «Devuelto a…», «Respondido» y «Archivado», en un orden estable.
import { armarRecorrido } from '../../../src/modules/consulta/domain/recorrido-publico.js';
import type {
  HechosDeArchivo,
  HechosDeDerivacion,
  HechosDeRespuesta,
} from '../../../src/modules/consulta/domain/seguimiento-publico.port.js';

const MESA = 'area-mesa';
const SECRETARIA = 'area-secretaria';
const DIRECCION = 'area-direccion';
const NOMBRES = new Map([
  [MESA, 'Mesa de Partes'],
  [SECRETARIA, 'Secretaría Académica'],
  [DIRECCION, 'Dirección General'],
]);
const hora = (h: number, dia = 2) =>
  new Date(`2026-12-${String(dia).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`);

const derivacion = (extra: Partial<HechosDeDerivacion> = {}): HechosDeDerivacion => ({
  areaDestinoId: SECRETARIA,
  finalidad: 'ATENCION',
  esDevolucion: false,
  creadaEn: hora(15),
  recibidaEn: null,
  vigente: true,
  ...extra,
});
const base = { recibidoEn: hora(14), nombres: NOMBRES };
const textos = (r: ReturnType<typeof armarRecorrido>) => r.map((p) => p.texto);

describe('armarRecorrido', () => {
  test('solo el ingreso: «Recibido en Mesa de Partes»', () => {
    const r = armarRecorrido({ ...base, derivaciones: [], respuestas: [], archivo: null });
    expect(r).toEqual([
      { en: hora(14), area: 'Mesa de Partes', texto: 'Recibido en Mesa de Partes' },
    ]);
  });

  test('derivado para atención y recibido', () => {
    const r = armarRecorrido({
      ...base,
      derivaciones: [derivacion({ recibidaEn: hora(16) })],
      respuestas: [],
      archivo: null,
    });
    expect(textos(r)).toEqual([
      'Recibido en Mesa de Partes',
      'Enviado a Secretaría Académica',
      'Recibido en Secretaría Académica',
    ]);
    expect(r[2]!.area).toBe('Secretaría Académica');
  });

  test('para conocimiento lo dice', () => {
    const r = armarRecorrido({
      ...base,
      derivaciones: [derivacion({ areaDestinoId: DIRECCION, finalidad: 'CONOCIMIENTO' })],
      respuestas: [],
      archivo: null,
    });
    expect(textos(r)).toContain('Enviado a Dirección General para su conocimiento');
  });

  test('devuelto a Mesa de Partes, sin mostrar motivo', () => {
    const r = armarRecorrido({
      ...base,
      derivaciones: [
        derivacion({ vigente: false }),
        derivacion({ areaDestinoId: MESA, esDevolucion: true, creadaEn: hora(17) }),
      ],
      respuestas: [],
      archivo: null,
    });
    expect(textos(r)).toContain('Devuelto a Mesa de Partes');
    expect(JSON.stringify(r)).not.toMatch(/motivo|indicaciones/i);
  });

  test('respondido y archivado, con el área que actuó', () => {
    const respuesta: HechosDeRespuesta = {
      id: 'r1',
      areaId: SECRETARIA,
      areaNombre: 'Secretaría Académica',
      registradaEn: hora(18),
    };
    const archivo: HechosDeArchivo = { archivadoEn: hora(19), areaId: SECRETARIA };
    const r = armarRecorrido({
      ...base,
      derivaciones: [derivacion()],
      respuestas: [respuesta],
      archivo,
    });
    expect(r.slice(-2)).toEqual([
      { en: hora(18), area: 'Secretaría Académica', texto: 'Respondido' },
      { en: hora(19), area: 'Secretaría Académica', texto: 'Archivado' },
    ]);
  });

  test('archivado desde Mesa de Partes sin derivar', () => {
    const r = armarRecorrido({
      ...base,
      derivaciones: [],
      respuestas: [],
      archivo: { archivadoEn: hora(16), areaId: MESA },
    });
    expect(r.at(-1)).toEqual({ en: hora(16), area: 'Mesa de Partes', texto: 'Archivado' });
  });

  test('un área desactivada se sigue nombrando (el nombre viene del mapa que incluye inactivas)', () => {
    const r = armarRecorrido({
      ...base,
      derivaciones: [derivacion({ areaDestinoId: 'area-vieja' })],
      respuestas: [],
      archivo: null,
      nombres: new Map([...NOMBRES, ['area-vieja', 'Oficina cerrada']]),
    });
    expect(textos(r)).toContain('Enviado a Oficina cerrada');
  });

  test('un área sin nombre conocido usa un texto neutro, nunca el id', () => {
    const r = armarRecorrido({
      ...base,
      derivaciones: [derivacion({ areaDestinoId: 'desconocida' })],
      respuestas: [],
      archivo: null,
    });
    expect(textos(r)).toContain('Enviado a otra área');
    expect(JSON.stringify(r)).not.toContain('desconocida');
  });

  test('el orden es por fecha y, con la misma fecha, por tipo de paso (estable)', () => {
    const mismo = hora(15);
    const r = armarRecorrido({
      recibidoEn: mismo,
      nombres: NOMBRES,
      derivaciones: [derivacion({ creadaEn: mismo, recibidaEn: mismo })],
      respuestas: [
        { id: 'r', areaId: SECRETARIA, areaNombre: 'Secretaría Académica', registradaEn: mismo },
      ],
      archivo: { archivadoEn: mismo, areaId: SECRETARIA },
    });
    expect(textos(r)).toEqual([
      'Recibido en Mesa de Partes',
      'Enviado a Secretaría Académica',
      'Recibido en Secretaría Académica',
      'Respondido',
      'Archivado',
    ]);
  });
});
