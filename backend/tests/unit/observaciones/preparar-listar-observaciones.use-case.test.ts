// T010 — PrepararObservacionUseCase y ListarObservacionesUseCase (FR-001, FR-028; ADR-029): si el
// usuario puede observar y por qué no; el listado con el estado del aviso según el envío guardado.
import { ListarObservacionesUseCase } from '../../../src/modules/observaciones/application/listar-observaciones.js';
import { PrepararObservacionUseCase } from '../../../src/modules/observaciones/application/preparar-observacion.js';
import { avisoDe } from '../../../src/modules/observaciones/application/estado-aviso.js';
import { Observacion } from '../../../src/modules/observaciones/domain/observacion.js';
import { PoliticaObservacion } from '../../../src/modules/observaciones/domain/politica-observacion.js';
import { AccesoDenegadoError, NoEncontradoError } from '../../../src/shared/errores.js';
import { armarPuertos, AREA, EXPEDIENTE, USUARIO, uow, type OpcionesDobles } from './dobles.js';

const observacion = (numero: number, envioId: string | null = null) =>
  Observacion.reconstruir({
    id: `0192f0c0-0000-7000-8000-0000000000${String(numero).padStart(2, '0')}`,
    expedienteId: EXPEDIENTE,
    expedienteCodigo: 'EXP-2026-000001',
    numero,
    motivo: `Motivo ${numero}`,
    areaId: AREA,
    areaNombre: 'Secretaría Académica',
    responsableId: USUARIO.id,
    responsableRol: 'USUARIO_AREA',
    envioId,
    claveIdempotencia: `0192f0c0-0000-7000-8000-0000000cc0${numero}`,
    registradaEn: new Date(`2026-12-1${numero}T15:00:00.000Z`),
  });

describe('PrepararObservacionUseCase', () => {
  const armar = (opciones: OpcionesDobles = {}) => {
    const d = armarPuertos(opciones);
    return new PrepararObservacionUseCase({
      compuerta: d.puertos.compuerta,
      expedientes: d.puertos.expedientes,
      repositorio: d.puertos.repositorio,
      politica: new PoliticaObservacion(),
    });
  };

  it('con atención vigente y sin observación vigente puede observar', async () => {
    expect(await armar().ejecutar(EXPEDIENTE, USUARIO)).toEqual({
      puedeObservar: true,
      motivo: null,
    });
  });

  it('indica el motivo cuando no puede', async () => {
    const e = armar({ estado: { atencionVigente: false, soloConocimiento: true } });
    expect(await e.ejecutar(EXPEDIENTE, USUARIO)).toEqual({
      puedeObservar: false,
      motivo: 'SOLO_CONOCIMIENTO',
    });
  });

  it('con una observación vigente indica OBSERVACION_YA_VIGENTE', async () => {
    const e = armar({ previas: [observacion(1)] });
    expect(await e.ejecutar(EXPEDIENTE, USUARIO)).toEqual({
      puedeObservar: false,
      motivo: 'OBSERVACION_YA_VIGENTE',
    });
  });

  it('el rol de Mesa de Partes nunca puede (FR-003)', async () => {
    expect(await armar().ejecutar(EXPEDIENTE, { ...USUARIO, rol: 'OPERADOR_MESA_PARTES' })).toEqual(
      { puedeObservar: false, motivo: 'ROL_SIN_PERMISO' },
    );
  });

  it('un expediente inexistente es 404', async () => {
    await expect(armar({ expediente: null }).ejecutar(EXPEDIENTE, USUARIO)).rejects.toBeInstanceOf(
      NoEncontradoError,
    );
  });
});

describe('avisoDe (ADR-029)', () => {
  it('sin envío es SIN_CORREO', () => {
    expect(avisoDe(null, new Map())).toEqual({ estado: 'SIN_CORREO' });
  });

  it('con envío sin estado leído es PENDIENTE', () => {
    expect(avisoDe('e1', new Map())).toEqual({ estado: 'PENDIENTE' });
  });

  it('con estado leído lo devuelve con sus intentos', () => {
    const enviadoEn = new Date(5);
    expect(
      avisoDe('e1', new Map([['e1', { estado: 'FALLIDO', intentos: 7, enviadoEn: null }]])),
    ).toEqual({
      estado: 'FALLIDO',
      intentos: 7,
      enviadoEn: null,
    });
    expect(
      avisoDe('e1', new Map([['e1', { estado: 'ENVIADO', intentos: 1, enviadoEn }]])),
    ).toMatchObject({ estado: 'ENVIADO', enviadoEn });
  });
});

describe('ListarObservacionesUseCase', () => {
  const armar = (opciones: OpcionesDobles = {}, acceso = true) => {
    const d = armarPuertos(opciones);
    const caso = new ListarObservacionesUseCase({
      repositorio: d.puertos.repositorio,
      acceso: { accesoDeArea: async () => ({ datos: acceso, documentos: acceso, voucher: false }) },
      expedientes: d.puertos.expedientes,
      notificador: {
        estadosDe: async () =>
          new Map([['env-1', { estado: 'FALLIDO' as const, intentos: 7, enviadoEn: null }]]),
      },
      historial: d.puertos.historial,
      uow,
    });
    return { ...d, caso };
  };

  it('lista de la más reciente a la más antigua, con vigente y estado del aviso', async () => {
    const primera = observacion(1, 'env-1');
    const { caso } = armar({ previas: [primera, observacion(2)], subsanadas: [primera.id] });
    const lista = await caso.ejecutar(EXPEDIENTE, USUARIO);
    expect(lista.map((x) => x.observacion.numero)).toEqual([2, 1]);
    expect(lista[0]).toMatchObject({
      vigente: true,
      subsanacion: null,
      aviso: { estado: 'SIN_CORREO' },
    });
    expect(lista[1]).toMatchObject({
      vigente: false,
      aviso: { estado: 'FALLIDO', intentos: 7 },
    });
    expect(lista[1]!.subsanacion).not.toBeNull();
  });

  it('sin acceso por derivación vigente: 403 y queda ACCESO_DENEGADO sin contenido (FR-029)', async () => {
    const { caso, eventos } = armar({ previas: [observacion(1)] }, false);
    await expect(caso.ejecutar(EXPEDIENTE, USUARIO)).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(eventos).toMatchObject([
      { accion: 'ACCESO_DENEGADO', detalle: { motivo: 'SIN_DERIVACION_VIGENTE' } },
    ]);
    expect(JSON.stringify(eventos)).not.toContain('Motivo 1');
  });

  it('un expediente inexistente es 404', async () => {
    const { caso } = armar({ expediente: null });
    await expect(caso.ejecutar(EXPEDIENTE, USUARIO)).rejects.toBeInstanceOf(NoEncontradoError);
  });
});
