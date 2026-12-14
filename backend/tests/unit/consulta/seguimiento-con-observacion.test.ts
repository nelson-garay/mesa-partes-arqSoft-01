// T040 — El seguimiento con observación (B1, B2; FR-015, FR-016, FR-017; ADR-028): `observacion` está
// ausente sin una vigente (aunque haya habido antes), trae solo la lista blanca con una vigente, el
// recorrido y el estado no cambian y `calcularEstado` conserva su firma.
import { jest } from '@jest/globals';
import { ConsultarSeguimientoUseCase } from '../../../src/modules/consulta/application/consultar-seguimiento.use-case.js';
import { calcularEstado } from '../../../src/modules/consulta/domain/estado-publico.js';
import type { ObservacionesPublicas } from '../../../src/modules/consulta/domain/observaciones-publicas.port.js';
import type { HechosDeSeguimiento } from '../../../src/modules/consulta/domain/seguimiento-publico.port.js';
import { CLAVE_BUENA, CODIGO, ORIGEN, armarAutenticador } from './dobles.js';

const SECRETARIA = 'area-secretaria';
const hechos: HechosDeSeguimiento = {
  derivaciones: [
    {
      areaDestinoId: SECRETARIA,
      finalidad: 'ATENCION',
      esDevolucion: false,
      creadaEn: new Date('2026-12-03T15:00:00.000Z'),
      recibidaEn: new Date('2026-12-04T15:00:00.000Z'),
      vigente: true,
    },
  ],
  archivo: null,
};

const OBSERVACION = {
  id: 'obs-1',
  motivo: 'Falta la copia legible de su DNI.',
  registradaEn: new Date('2026-12-10T15:00:00.000Z'),
};
const DOCUMENTOS = [
  {
    id: 'doc-1',
    nombre: 'solicitud.pdf',
    clase: 'SOLICITUD' as const,
    presentadoEn: new Date('2026-12-02T15:00:00.000Z'),
  },
];

function armar(observaciones?: ObservacionesPublicas) {
  const base = armarAutenticador();
  const caso = new ConsultarSeguimientoUseCase({
    autenticador: base.autenticador,
    seguimiento: { hechosDe: async () => hechos },
    respuestas: { deExpediente: async () => [], documentoDeExpediente: async () => null },
    nombres: { nombres: async () => new Map([[SECRETARIA, 'Secretaría Académica']]) },
    historial: base.historial,
    ...(observaciones ? { observaciones } : {}),
  });
  return { ...base, caso };
}

const consultar = async (caso: ConsultarSeguimientoUseCase) => {
  const r = await caso.ejecutar({ codigo: CODIGO, clave: CLAVE_BUENA, origen: ORIGEN });
  if (r.tipo !== 'OK') throw new Error(`Se esperaba OK y fue ${r.tipo}`);
  return r.seguimiento;
};

describe('sin observación vigente (B2, FR-015)', () => {
  it('la clave `observacion` no existe y no se piden documentos', async () => {
    const documentosVigentes = jest.fn(async () => DOCUMENTOS);
    const { caso } = armar({ vigenteDe: async () => null, documentosVigentes });
    const s = await consultar(caso);
    expect('observacion' in s).toBe(false);
    expect(documentosVigentes).not.toHaveBeenCalled();
  });

  it('sin el puerto, el cuerpo es idéntico al de 005', async () => {
    const s = await consultar(armar().caso);
    expect(Object.keys(s).sort()).toEqual(
      [
        'areaActual',
        'codigo',
        'estado',
        'estadoTexto',
        'recibidoEn',
        'recorrido',
        'respuestas',
        'tipoTramite',
      ].sort(),
    );
  });
});

describe('con observación vigente (B1, FR-015, FR-017)', () => {
  const conObservacion = () =>
    armar({ vigenteDe: async () => OBSERVACION, documentosVigentes: async () => DOCUMENTOS });

  it('trae `desde`, `motivo` y los documentos vigentes, y nada más', async () => {
    const s = await consultar(conObservacion().caso);
    expect(s.observacion).toEqual({
      desde: OBSERVACION.registradaEn,
      motivo: OBSERVACION.motivo,
      documentos: DOCUMENTOS,
    });
    expect(Object.keys(s.observacion!).sort()).toEqual(['desde', 'documentos', 'motivo']);
    expect(Object.keys(s.observacion!.documentos[0]!).sort()).toEqual([
      'clase',
      'id',
      'nombre',
      'presentadoEn',
    ]);
  });

  it('no filtra nombres de personal, rol, área, huella ni datos del aviso', async () => {
    const s = await consultar(conObservacion().caso);
    expect(JSON.stringify(s.observacion)).not.toMatch(
      /huella|sha256|ruta|rol|responsable|envio|aviso|areaId/i,
    );
  });

  it('el estado, el área y el recorrido son los mismos que sin observación (FR-016)', async () => {
    const sin = await consultar(armar().caso);
    const con = await consultar(conObservacion().caso);
    expect(con.estado).toBe(sin.estado);
    expect(con.estadoTexto).toBe(sin.estadoTexto);
    expect(con.areaActual).toBe(sin.areaActual);
    expect(con.recorrido).toEqual(sin.recorrido);
    expect(con.recorrido.map((p) => p.texto).join(' ')).not.toMatch(/observa|subsana/i);
  });

  it('lee la observación y sus documentos; el seguimiento sigue registrando solo SEGUIMIENTO_CONSULTADO', async () => {
    const { caso, historial } = conObservacion();
    await consultar(caso);
    expect(historial.eventos.map((e) => e.accion)).toEqual(['SEGUIMIENTO_CONSULTADO']);
  });
});

describe('calcularEstado no cambia (ADR-028, ADR-031)', () => {
  it('sigue recibiendo solo derivaciones, respuestas y archivo', () => {
    expect(calcularEstado.length).toBe(1);
    expect(calcularEstado({ derivaciones: [], respuestas: [], archivo: null })).toBe('RECIBIDO');
    expect(
      calcularEstado({ derivaciones: hechos.derivaciones, respuestas: [], archivo: null }),
    ).toBe('EN_TRAMITE');
  });
});
