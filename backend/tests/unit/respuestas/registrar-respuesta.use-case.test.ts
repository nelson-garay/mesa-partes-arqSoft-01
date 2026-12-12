// T014 — RegistrarRespuestaUseCase con dobles de los puertos (H1-E1, E3, E7; research D11, D12):
// orden compuerta → política → documentos → guardar → evento → aviso; sin correo no encola aviso;
// un fallo del evento revierte y descarta los archivos; el reintento con la misma clave devuelve
// la original; una corrección valida el mismo expediente.
import { RegistrarRespuestaUseCase } from '../../../src/modules/respuestas/application/registrar-respuesta.use-case.js';
import { PoliticaRespuesta } from '../../../src/modules/respuestas/domain/politica-respuesta.js';
import {
  AccesoDenegadoError,
  CorreccionInvalidaError,
  DatosInvalidosError,
  ExpedienteArchivadoError,
  NoEncontradoError,
} from '../../../src/shared/errores.js';
import {
  armarPuertos,
  CLAVE,
  EXPEDIENTE,
  OTRO_EXPEDIENTE,
  RUTA,
  TEMPORAL,
  USUARIO,
  reloj,
  uow,
  type OpcionesDobles,
} from './dobles.js';

const armar = (opciones: OpcionesDobles = {}) => {
  const d = armarPuertos(opciones);
  const caso = new RegistrarRespuestaUseCase({
    ...d.puertos,
    politica: new PoliticaRespuesta(),
    uow,
    reloj,
  });
  return { ...d, caso };
};

const orden = (extra: Record<string, unknown> = {}) => ({
  expedienteId: EXPEDIENTE,
  usuario: USUARIO,
  claveIdempotencia: CLAVE,
  texto: 'Se atendió su solicitud.',
  adjuntoIds: [] as string[],
  corrigeId: null,
  ...extra,
});

describe('RegistrarRespuestaUseCase', () => {
  it('registra con el orden compuerta → documentos → guardar → evento → aviso (H1-E1)', async () => {
    const { caso, pasos, respuestas, eventos } = armar();
    const r = await caso.ejecutar(orden({ adjuntoIds: [TEMPORAL] }));
    expect(r.repetida).toBe(false);
    expect(pasos).toEqual([
      'compuerta',
      'documentos',
      'guardar',
      'guardar-documento',
      'evento:DOCUMENTO_RESPUESTA_INCORPORADO',
      'evento:RESPUESTA_REGISTRADA',
      'aviso',
    ]);
    expect(respuestas[0]).toMatchObject({
      expedienteId: EXPEDIENTE,
      areaId: USUARIO.areaId,
      areaNombre: 'Secretaría Académica',
      responsableId: USUARIO.id,
      responsableRol: 'USUARIO_AREA',
      texto: 'Se atendió su solicitud.',
    });
    expect(eventos.map((e) => e.accion)).toEqual([
      'DOCUMENTO_RESPUESTA_INCORPORADO',
      'RESPUESTA_REGISTRADA',
    ]);
    expect(r.documentos).toHaveLength(1);
    expect(r.documentos[0]!.id).toBe(RUTA.slice(-36));
  });

  it('la política se aplica con el bloqueo ya tomado y antes de tocar los documentos', async () => {
    const { caso, pasos, confirmados } = armar({
      estado: { atencionVigente: false, soloConocimiento: true },
    });
    await expect(caso.ejecutar(orden({ adjuntoIds: [TEMPORAL] }))).rejects.toBeInstanceOf(
      AccesoDenegadoError,
    );
    expect(pasos.filter((p) => !p.startsWith('evento:'))).toEqual(['compuerta']);
    expect(confirmados).toEqual([]);
  });

  it('una denegación queda registrada como ACCESO_DENEGADO con el motivo, aparte de la transacción', async () => {
    const { caso, eventos } = armar({ estado: { atencionVigente: false } });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(eventos).toMatchObject([
      {
        accion: 'ACCESO_DENEGADO',
        entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE },
        detalle: { motivo: 'SIN_ATENCION_VIGENTE' },
      },
    ]);
  });

  it('un expediente archivado responde 409 y no crea nada (H1-E9)', async () => {
    const { caso, respuestas, eventos } = armar({ estado: { archivado: true } });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(ExpedienteArchivadoError);
    expect(respuestas).toEqual([]);
    expect(eventos).toEqual([]);
  });

  it('un expediente inexistente es 404', async () => {
    const { caso } = armar({ expediente: null });
    await expect(caso.ejecutar(orden())).rejects.toBeInstanceOf(NoEncontradoError);
  });

  it('sin texto no se registra (H1-E5)', async () => {
    const { caso, respuestas } = armar();
    await expect(caso.ejecutar(orden({ texto: '   ' }))).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(respuestas).toEqual([]);
  });

  describe('aviso al administrado (FR-006, D12)', () => {
    it('con correo encola el aviso con el envioId guardado en la respuesta', async () => {
      const { caso, avisos, respuestas } = armar({ expediente: { tieneCorreo: true } });
      const r = await caso.ejecutar(orden());
      expect(avisos).toHaveLength(1);
      expect(respuestas[0]!.envioId).toBe(avisos[0]!.envioId);
      expect(r.aviso).toEqual({ estado: 'PENDIENTE' });
    });

    it('sin correo no encola aviso ni falla', async () => {
      const { caso, avisos, respuestas, pasos } = armar({ expediente: { tieneCorreo: false } });
      const r = await caso.ejecutar(orden());
      expect(avisos).toEqual([]);
      expect(respuestas[0]!.envioId).toBeNull();
      expect(pasos).not.toContain('aviso');
      expect(r.aviso).toEqual({ estado: 'SIN_CORREO' });
    });
  });

  describe('atomicidad (ADR-011, ADR-012)', () => {
    it('si falla el evento, el error sale y los archivos enlazados se descartan', async () => {
      const { caso, descartados } = armar({ fallaElEvento: true });
      await expect(caso.ejecutar(orden({ adjuntoIds: [TEMPORAL] }))).rejects.toThrow(
        'el historial no responde',
      );
      expect(descartados).toEqual([RUTA]);
    });

    it('si falla el encolado del aviso, también se descartan los archivos', async () => {
      const { caso, descartados } = armar({ fallaElAviso: true });
      await expect(caso.ejecutar(orden({ adjuntoIds: [TEMPORAL] }))).rejects.toThrow(
        'la cola no responde',
      );
      expect(descartados).toEqual([RUTA]);
    });

    it('sin archivos enlazados no descarta nada', async () => {
      const { caso, descartados } = armar({ fallaElEvento: true });
      await expect(caso.ejecutar(orden())).rejects.toThrow();
      expect(descartados).toEqual([]);
    });
  });

  describe('idempotencia (H1-E7)', () => {
    it('con la misma clave devuelve la respuesta original sin duplicar ni avisar', async () => {
      const { caso, respuestas, avisos, eventos } = armar();
      const primera = await caso.ejecutar(orden());
      const segunda = await caso.ejecutar(orden());
      expect(segunda.repetida).toBe(true);
      expect(segunda.respuesta.id).toBe(primera.respuesta.id);
      expect(respuestas).toHaveLength(1);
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

  describe('corrección (FR-004)', () => {
    it('apunta a una respuesta anterior del mismo expediente', async () => {
      const { caso, respuestas } = armar();
      const original = await caso.ejecutar(orden());
      const c = await caso.ejecutar(
        orden({
          claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc02',
          corrigeId: original.respuesta.id,
          texto: 'Corrección.',
        }),
      );
      expect(c.respuesta.corrigeId).toBe(original.respuesta.id);
      expect(respuestas).toHaveLength(2);
      expect(respuestas[0]!.texto).toBe('Se atendió su solicitud.');
    });

    it('una respuesta de otro expediente o inexistente no se puede corregir', async () => {
      const { caso, respuestas } = armar();
      await caso.ejecutar(orden({ expedienteId: OTRO_EXPEDIENTE }));
      const ajena = respuestas[0]!.id;
      for (const corrigeId of [ajena, '0192f0c0-0000-7000-8000-0000000fffff']) {
        await expect(
          caso.ejecutar(
            orden({ claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc03', corrigeId }),
          ),
        ).rejects.toBeInstanceOf(CorreccionInvalidaError);
      }
    });
  });
});
