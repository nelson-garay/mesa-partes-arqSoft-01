// T112/T122/T123 (unitarias): enviados y recorrido (FR-027, FR-031, H3-E7, H3-E8).
import { ConsultarEnviadosUseCase } from '../../../src/modules/derivacion/application/consultar-enviados.use-case.js';
import { ConsultarRecorridoUseCase } from '../../../src/modules/derivacion/application/consultar-recorrido.use-case.js';
import { NoEncontradoError } from '../../../src/shared/errores.js';
import {
  ADMINISTRATIVO,
  armarPuertos,
  derivacionRegistrada,
  DIRECCION,
  EXPEDIENTE,
  OPERADOR,
  SECRETARIA,
  SECRETARIO,
  UNIDAD,
} from './dobles.js';

const D1 = '0192f0c0-0000-7000-8000-0000000000b1'; // Mesa → Secretaría, DERIVADA
const D2 = '0192f0c0-0000-7000-8000-0000000000b2'; // Secretaría → Unidad, RECIBIDA
const D3 = '0192f0c0-0000-7000-8000-0000000000b3'; // Secretaría → Dirección, DEVUELTA
const D4 = '0192f0c0-0000-7000-8000-0000000000b4'; // Dirección → Secretaría (la devolución)
const OTRO_EXPEDIENTE = '0192f0c0-0000-7000-8000-000000000002';

function armar() {
  const p = armarPuertos();
  const t = (min: number) => new Date(Date.UTC(2026, 2, 2, 15, min));
  p.derivaciones.push(
    derivacionRegistrada({
      id: D1,
      creadaEn: t(0),
      estado: 'DERIVADA',
      recibidaEn: t(5),
      recibidaPor: SECRETARIO.id,
      cerradaEn: t(10),
      cerradaPor: SECRETARIO.id,
      cerradaPorDerivacionId: D2,
    }),
    derivacionRegistrada({
      id: D2,
      creadaEn: t(10),
      areaOrigenId: SECRETARIA,
      areaDestinoId: UNIDAD,
      derivaDesdeId: D1,
      estado: 'RECIBIDA',
      recibidaEn: t(20),
      recibidaPor: ADMINISTRATIVO.id,
    }),
    derivacionRegistrada({
      id: D3,
      creadaEn: t(11),
      areaOrigenId: SECRETARIA,
      areaDestinoId: DIRECCION,
      derivaDesdeId: D1,
      finalidad: 'CONOCIMIENTO',
      estado: 'DEVUELTA',
      cerradaEn: t(30),
      cerradaPor: SECRETARIO.id,
      cerradaPorDerivacionId: D4,
    }),
    derivacionRegistrada({
      id: D4,
      creadaEn: t(30),
      areaOrigenId: DIRECCION,
      areaDestinoId: SECRETARIA,
      esDevolucion: true,
      devuelveId: D3,
      indicaciones: 'No corresponde a Dirección.',
      estado: 'PENDIENTE_RECEPCION',
    }),
    derivacionRegistrada({
      id: '0192f0c0-0000-7000-8000-0000000000b5',
      expedienteId: OTRO_EXPEDIENTE,
      expedienteCodigo: 'EXP-2026-000002',
      creadaEn: t(40),
      areaOrigenId: SECRETARIA,
      areaDestinoId: UNIDAD,
      estado: 'PENDIENTE_RECEPCION',
    }),
  );
  return {
    ...p,
    enviados: new ConsultarEnviadosUseCase(p),
    recorrido: new ConsultarRecorridoUseCase(p),
  };
}

describe('ConsultarEnviadosUseCase', () => {
  it('lista solo lo que derivó el área, de la más reciente a la más antigua, con su estado actual', async () => {
    const { enviados } = armar();
    const r = await enviados.ejecutar({
      usuario: SECRETARIO,
      filtros: { pagina: 1, tamano: 20 },
    });
    expect(r.total).toBe(3);
    expect(r.elementos.map((d) => d.id)).toEqual(['0192f0c0-0000-7000-8000-0000000000b5', D3, D2]);
    const devuelta = r.elementos.find((d) => d.id === D3)!;
    expect(devuelta).toMatchObject({
      estado: 'DEVUELTA',
      motivoDevolucion: 'No corresponde a Dirección.',
      areaDestino: { id: DIRECCION, nombre: 'Dirección General' },
    });
    const recibida = r.elementos.find((d) => d.id === D2)!;
    expect(recibida).toMatchObject({
      estado: 'RECIBIDA',
      recibida: { por: 'otro' },
      motivoDevolucion: null,
      tipoTramite: 'Constancia de estudios',
    });
  });

  it('no incluye datos del administrado ni el documento de derivación', async () => {
    const { enviados } = armar();
    const r = await enviados.ejecutar({ usuario: SECRETARIO, filtros: { pagina: 1, tamano: 20 } });
    for (const d of r.elementos) {
      expect(d).not.toHaveProperty('administrado');
      expect(d.documento).toBeNull();
    }
  });

  it('pasa el área del usuario y los filtros al repositorio', async () => {
    const { enviados, filtrosEnviados } = armar();
    await enviados.ejecutar({
      usuario: ADMINISTRATIVO,
      filtros: { estado: 'RECIBIDA', codigo: 'EXP', pagina: 2, tamano: 5 },
    });
    expect(filtrosEnviados).toMatchObject([
      { areaId: UNIDAD, estado: 'RECIBIDA', codigo: 'EXP', pagina: 2, tamano: 5 },
    ]);
  });

  it('un área que no derivó nada recibe una lista vacía', async () => {
    const { enviados } = armar();
    expect(
      await enviados.ejecutar({ usuario: ADMINISTRATIVO, filtros: { pagina: 1, tamano: 20 } }),
    ).toEqual({ elementos: [], total: 0 });
  });
});

describe('ConsultarRecorridoUseCase', () => {
  const ids = (r: { derivaciones: Array<{ id: string }> }) => r.derivaciones.map((d) => d.id);

  it('Mesa de Partes ve el recorrido completo, en orden y sin documento', async () => {
    const { recorrido } = armar();
    const r = await recorrido.ejecutar({ expedienteId: EXPEDIENTE, usuario: OPERADOR });
    expect(r).toMatchObject({ codigo: 'EXP-2026-000001', completo: true });
    expect(ids(r)).toEqual([D1, D2, D3, D4]);
    expect(r.derivaciones.every((d) => d.documento === null)).toBe(true);
    expect(r.derivaciones[2]).toMatchObject({
      responsable: { nombreUsuario: 'operador.uno', rol: 'OPERADOR_MESA_PARTES' },
    });
  });

  it('un área con derivación vigente ve el recorrido completo', async () => {
    const { recorrido } = armar();
    const r = await recorrido.ejecutar({ expedienteId: EXPEDIENTE, usuario: ADMINISTRATIVO });
    expect(r.completo).toBe(true);
    expect(ids(r)).toEqual([D1, D2, D3, D4]);
  });

  it('un área sin derivación vigente ve solo su actuación (H3-E7, FR-026)', async () => {
    const { recorrido, derivaciones } = armar();
    // Dirección recibió D3, pero la devolvió: ya no tiene una vigente. Solo ve D3 y D4.
    const r = await recorrido.ejecutar({
      expedienteId: EXPEDIENTE,
      usuario: { ...SECRETARIO, areaId: DIRECCION },
    });
    expect(r.completo).toBe(false);
    expect(ids(r)).toEqual([D3, D4]);
    expect(derivaciones).toHaveLength(5);
  });

  it('un área que nunca participó recibe un recorrido parcial vacío', async () => {
    const { recorrido } = armar();
    const r = await recorrido.ejecutar({
      expedienteId: EXPEDIENTE,
      usuario: { ...ADMINISTRATIVO, areaId: '0192f0c0-0000-7000-8000-0000000000c9' },
    });
    expect(r).toMatchObject({ completo: false, derivaciones: [] });
  });

  it('un expediente que no existe es NoEncontradoError', async () => {
    const { recorrido } = armar();
    await expect(
      recorrido.ejecutar({
        expedienteId: '0192f0c0-0000-7000-8000-00000000ffff',
        usuario: OPERADOR,
      }),
    ).rejects.toBeInstanceOf(NoEncontradoError);
  });
});
