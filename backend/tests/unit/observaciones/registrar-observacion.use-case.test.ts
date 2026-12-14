// T009 — RegistrarObservacionUseCase con dobles de los puertos (A2 a A8, A11, A13; ADR-027, ADR-029,
// ADR-030): orden compuerta → guardar → evento → aviso; sin correo no encola aviso; un fallo del
// evento o del aviso sale como error (la unidad de trabajo revierte todo); la repetición con la misma
// clave devuelve la original; la denegación queda registrada aparte.
import { RegistrarObservacionUseCase } from '../../../src/modules/observaciones/application/registrar-observacion.js';
import { Observacion } from '../../../src/modules/observaciones/domain/observacion.js';
import { PoliticaObservacion } from '../../../src/modules/observaciones/domain/politica-observacion.js';
import {
  AccesoDenegadoError,
  DatosInvalidosError,
  ExpedienteArchivadoError,
  NoEncontradoError,
  ObservacionYaVigenteError,
} from '../../../src/shared/errores.js';
import {
  armarPuertos,
  CLAVE,
  EXPEDIENTE,
  MOTIVO,
  OTRO_EXPEDIENTE,
  USUARIO,
  reloj,
  uow,
  type OpcionesDobles,
} from './dobles.js';

const armar = (opciones: OpcionesDobles = {}) => {
  const d = armarPuertos(opciones);
  const caso = new RegistrarObservacionUseCase({
    ...d.puertos,
    politica: new PoliticaObservacion(),
    uow,
    reloj,
  });
  return { ...d, caso };
};

const orden = (extra: Record<string, unknown> = {}) => ({
  expedienteId: EXPEDIENTE,
  usuario: USUARIO,
  claveIdempotencia: CLAVE,
  motivo: MOTIVO,
  ...extra,
});

const previa = (numero: number, expedienteId = EXPEDIENTE) =>
  Observacion.reconstruir({
    id: `0192f0c0-0000-7000-8000-0000000000${String(numero).padStart(2, '0')}`,
    expedienteId,
    expedienteCodigo: 'EXP-2026-000001',
    numero,
    motivo: 'Anterior.',
    areaId: USUARIO.areaId,
    areaNombre: USUARIO.areaNombre,
    responsableId: USUARIO.id,
    responsableRol: USUARIO.rol,
    envioId: null,
    claveIdempotencia: `0192f0c0-0000-7000-8000-0000000cc0${numero}`,
    registradaEn: new Date('2026-12-10T15:00:00.000Z'),
  });

describe('RegistrarObservacionUseCase', () => {
  it('registra con el orden compuerta → guardar → evento → aviso (A2, A7)', async () => {
    const { caso, pasos, observaciones, eventos } = armar();
    const r = await caso.ejecutar(orden());
    expect(r.repetida).toBe(false);
    expect(pasos).toEqual(['compuerta', 'guardar', 'evento:OBSERVACION_REGISTRADA', 'aviso']);
    expect(observaciones[0]).toMatchObject({
      expedienteId: EXPEDIENTE,
      numero: 1,
      areaId: USUARIO.areaId,
      areaNombre: 'Secretaría Académica',
      responsableId: USUARIO.id,
      responsableRol: 'USUARIO_AREA',
      motivo: MOTIVO,
      registradaEn: reloj.ahora(),
    });
    expect(eventos).toMatchObject([
      {
        accion: 'OBSERVACION_REGISTRADA',
        entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE, etiqueta: 'EXP-2026-000001' },
        detalle: {
          observacionId: r.observacion.id,
          numero: 1,
          areaId: USUARIO.areaId,
          aviso: true,
        },
      },
    ]);
  });

  it('guarda el motivo sin los espacios de los extremos', async () => {
    const { caso } = armar();
    const r = await caso.ejecutar(orden({ motivo: `  ${MOTIVO}  ` }));
    expect(r.observacion.motivo).toBe(MOTIVO);
  });

  it('la política se aplica con el bloqueo ya tomado y antes de escribir (A4)', async () => {
    const { caso, pasos, observaciones } = armar({
      estado: { atencionVigente: false, soloConocimiento: true },
    });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(pasos.filter((p) => !p.startsWith('evento:'))).toEqual(['compuerta']);
    expect(observaciones).toEqual([]);
  });

  it('Mesa de Partes (rol sin permiso) es denegada aunque llegara al caso de uso (FR-003)', async () => {
    const { caso, observaciones } = armar();
    await expect(
      caso.ejecutar(orden({ usuario: { ...USUARIO, rol: 'OPERADOR_MESA_PARTES' } })),
    ).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(observaciones).toEqual([]);
  });

  it('una denegación queda registrada como ACCESO_DENEGADO con el motivo y sin el contenido (FR-010)', async () => {
    const { caso, eventos } = armar({ estado: { atencionVigente: false } });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(eventos).toMatchObject([
      {
        accion: 'ACCESO_DENEGADO',
        entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE },
        detalle: { motivo: 'SIN_ATENCION_VIGENTE' },
      },
    ]);
    expect(JSON.stringify(eventos)).not.toContain(MOTIVO);
  });

  it('un expediente archivado responde 409 y no crea nada (A5)', async () => {
    const { caso, observaciones, eventos } = armar({ estado: { archivado: true } });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(ExpedienteArchivadoError);
    expect(observaciones).toEqual([]);
    expect(eventos).toEqual([]);
  });

  it('con una observación vigente rechaza la segunda con OBSERVACION_YA_VIGENTE (A6)', async () => {
    const { caso, observaciones, avisos } = armar({ previas: [previa(1)] });
    await expect(
      caso.ejecutar(orden({ claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc02' })),
    ).rejects.toBeInstanceOf(ObservacionYaVigenteError);
    expect(observaciones).toHaveLength(1);
    expect(avisos).toEqual([]);
  });

  it('tras subsanar la anterior se puede observar de nuevo, con el número siguiente', async () => {
    const anterior = previa(1);
    const { caso } = armar({ previas: [anterior], subsanadas: [anterior.id] });
    const r = await caso.ejecutar(
      orden({ claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc02' }),
    );
    expect(r.observacion.numero).toBe(2);
  });

  it('si la base rechaza la inserción (disparador), sale OBSERVACION_YA_VIGENTE y no queda evento ni aviso', async () => {
    const { caso, eventos, avisos } = armar({ fallaLaInsercion: true });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(ObservacionYaVigenteError);
    expect(eventos).toEqual([]);
    expect(avisos).toEqual([]);
  });

  it('un expediente inexistente es 404', async () => {
    const { caso } = armar({ expediente: null });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(NoEncontradoError);
  });

  it.each(['', '   ', 'x'.repeat(2001)])(
    'un motivo inválido no registra nada (A3): %#',
    async (motivo) => {
      const { caso, observaciones, eventos } = armar();
      await expect(caso.ejecutar(orden({ motivo }))).rejects.toBeInstanceOf(DatosInvalidosError);
      expect(observaciones).toEqual([]);
      expect(eventos).toEqual([]);
    },
  );

  describe('aviso al administrado (FR-011, FR-012)', () => {
    it('con correo encola el aviso con el envioId guardado en la observación', async () => {
      const { caso, avisos, observaciones } = armar({ expediente: { tieneCorreo: true } });
      const r = await caso.ejecutar(orden());
      expect(avisos).toHaveLength(1);
      expect(observaciones[0]!.envioId).toBe(avisos[0]!.envioId);
      expect(r.aviso).toEqual({ estado: 'PENDIENTE' });
    });

    it('sin correo no encola aviso ni falla: SIN_CORREO (A8)', async () => {
      const { caso, avisos, observaciones, pasos } = armar({ expediente: { tieneCorreo: false } });
      const r = await caso.ejecutar(orden());
      expect(avisos).toEqual([]);
      expect(observaciones[0]!.envioId).toBeNull();
      expect(pasos).not.toContain('aviso');
      expect(r.aviso).toEqual({ estado: 'SIN_CORREO' });
    });
  });

  describe('todo o nada (FR-009, A11)', () => {
    it('si falla el evento, el error sale (la transacción revierte observación y aviso)', async () => {
      const { caso, avisos } = armar({ fallaElEvento: true });
      await expect(caso.ejecutar(orden())).rejects.toThrow('el historial no responde');
      // El aviso se encola después del evento: no llega a programarse.
      expect(avisos).toEqual([]);
    });

    it('si falla el encolado del aviso, el error sale', async () => {
      const { caso } = armar({ fallaElAviso: true });
      await expect(caso.ejecutar(orden())).rejects.toThrow('la cola no responde');
    });
  });

  describe('idempotencia (A13)', () => {
    it('con la misma clave devuelve la observación original sin duplicar ni avisar', async () => {
      const { caso, observaciones, avisos, eventos } = armar();
      const primera = await caso.ejecutar(orden());
      const segunda = await caso.ejecutar(orden());
      expect(segunda.repetida).toBe(true);
      expect(segunda.observacion.id).toBe(primera.observacion.id);
      expect(observaciones).toHaveLength(1);
      expect(avisos).toHaveLength(1);
      expect(eventos).toHaveLength(1);
    });

    it('una clave ya usada en otro expediente es una entrada inválida', async () => {
      const { caso } = armar();
      await caso.ejecutar(orden());
      await expect(caso.ejecutar(orden({ expedienteId: OTRO_EXPEDIENTE }))).rejects.toBeInstanceOf(
        DatosInvalidosError,
      );
    });
  });
});
