// T033: derivar el ingreso (H1-E1 a E6; research D2, D3, D12, D14).
import { DerivarExpedienteUseCase } from '../../../src/modules/derivacion/application/derivar-expediente.use-case.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import {
  AccesoDenegadoError,
  AreaInactivaError,
  DatosInvalidosError,
  ExpedienteYaDerivadoError,
  NoEncontradoError,
} from '../../../src/shared/errores.js';
import {
  armarPuertos,
  EXPEDIENTE,
  INACTIVA,
  OPERADOR,
  reloj,
  SECRETARIA,
  TEMPORAL,
  UNIDAD,
  uow,
} from './dobles.js';

const CLAVE = '0192f0c0-0000-7000-8000-00000000cc01';
const POLITICA = {
  conocimientoConfirma: true,
  conocimientoDeriva: false,
  atencionSimultanea: false,
  clasesComunicacion: ['OFICIO', 'DOCUMENTO_EXTERNO'],
  exigeDocumentosCompletos: false,
};

const armar = (resumen: Parameters<typeof armarPuertos>[0] = {}) => {
  const p = armarPuertos(resumen);
  const caso = new DerivarExpedienteUseCase({
    ...p,
    politica: new PoliticaDerivacion(),
    configuracion: POLITICA,
    uow,
    reloj,
  });
  return { ...p, caso };
};

const orden = (extra: Record<string, unknown> = {}) => ({
  expedienteId: EXPEDIENTE,
  usuario: OPERADOR,
  claveIdempotencia: CLAVE,
  destinos: [{ areaId: SECRETARIA, finalidad: 'ATENCION' as const, indicaciones: 'Atender.' }],
  ...extra,
});

describe('DerivarExpedienteUseCase (ingreso)', () => {
  it('registra la derivación al área sugerida y guarda el área sugerida', async () => {
    const { caso, derivaciones, operaciones, eventos } = armar();
    const r = await caso.ejecutar(orden());
    expect(r.repetida).toBe(false);
    expect(derivaciones).toHaveLength(1);
    expect(derivaciones[0]).toMatchObject({
      areaDestinoId: SECRETARIA,
      areaSugeridaId: SECRETARIA,
      estado: 'PENDIENTE_RECEPCION',
    });
    expect(operaciones).toMatchObject([{ tipo: 'DERIVACION', claveIdempotencia: CLAVE }]);
    expect(r.derivaciones[0]).toMatchObject({
      expedienteCodigo: 'EXP-2026-000001',
      areaDestino: { id: SECRETARIA, nombre: 'Secretaría Académica' },
      responsable: { nombreUsuario: 'operador.uno', rol: 'OPERADOR_MESA_PARTES' },
      documento: null,
    });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      accion: 'EXPEDIENTE_DERIVADO',
      entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE, etiqueta: 'EXP-2026-000001' },
      detalle: {
        derivacionId: derivaciones[0]!.id,
        operacionId: operaciones[0]!.id,
        areaDestinoId: SECRETARIA,
        finalidad: 'ATENCION',
        areaSugeridaId: SECRETARIA,
        politica: POLITICA,
      },
    });
  });

  it('si el operador cambia el destino, conserva cuál era el sugerido', async () => {
    const { caso, derivaciones } = armar();
    await caso.ejecutar(
      orden({ destinos: [{ areaId: UNIDAD, finalidad: 'CONOCIMIENTO', indicaciones: 'Ver.' }] }),
    );
    expect(derivaciones[0]).toMatchObject({ areaDestinoId: UNIDAD, areaSugeridaId: SECRETARIA });
  });

  it('un ingreso fuera del catálogo no tiene área sugerida', async () => {
    const { caso, derivaciones } = armar({ areaDestinoId: null, claseDocumento: 'OFICIO' });
    await caso.ejecutar(orden());
    expect(derivaciones[0]!.areaSugeridaId).toBeNull();
  });

  it('bloquea, revisa, registra y marca derivado, en ese orden', async () => {
    const { caso, pasos } = armar();
    await caso.ejecutar(orden());
    expect(pasos).toEqual([
      'bloquear',
      'bloquearAreas',
      'marcarRevisadoSiFalta',
      'insertar',
      'marcarDerivado',
    ]);
  });

  it('un área inactiva se rechaza sin revisar ni registrar nada', async () => {
    const { caso, derivaciones, estado, eventos } = armar();
    await expect(
      caso.ejecutar(
        orden({ destinos: [{ areaId: INACTIVA, finalidad: 'ATENCION', indicaciones: 'x' }] }),
      ),
    ).rejects.toBeInstanceOf(AreaInactivaError);
    expect(derivaciones).toHaveLength(0);
    expect(estado.revisadoEn).toBeNull();
    expect(eventos).toHaveLength(0);
  });

  it('un área que no existe es una entrada inválida', async () => {
    const { caso } = armar();
    await expect(
      caso.ejecutar(
        orden({
          destinos: [
            {
              areaId: '0192f0c0-0000-7000-8000-00000000ffff',
              finalidad: 'ATENCION',
              indicaciones: 'x',
            },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
  });

  it('un expediente que no existe es NoEncontradoError', async () => {
    const { caso } = armar();
    await expect(
      caso.ejecutar(orden({ expedienteId: '0192f0c0-0000-7000-8000-00000000ffff' })),
    ).rejects.toBeInstanceOf(NoEncontradoError);
  });

  it('la misma Idempotency-Key del mismo usuario devuelve lo ya registrado', async () => {
    const { caso, derivaciones, eventos } = armar();
    const primera = await caso.ejecutar(orden());
    const segunda = await caso.ejecutar(orden());
    expect(segunda.repetida).toBe(true);
    expect(segunda.operacionId).toBe(primera.operacionId);
    expect(segunda.derivaciones.map((d) => d.id)).toEqual(primera.derivaciones.map((d) => d.id));
    expect(derivaciones).toHaveLength(1);
    expect(eventos).toHaveLength(1);
  });

  it('la clave de otra operación no sirve para otro expediente', async () => {
    const { caso, operaciones, derivaciones } = armar();
    await caso.ejecutar(orden());
    expect(operaciones).toHaveLength(1);
    await expect(
      caso.ejecutar(orden({ expedienteId: '0192f0c0-0000-7000-8000-000000000002' })),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    expect(derivaciones).toHaveLength(1);
  });

  it('otra clave sobre un ingreso ya derivado responde EXPEDIENTE_YA_DERIVADO', async () => {
    const { caso, derivaciones } = armar();
    await caso.ejecutar(orden());
    await expect(
      caso.ejecutar(orden({ claveIdempotencia: '0192f0c0-0000-7000-8000-00000000cc02' })),
    ).rejects.toBeInstanceOf(ExpedienteYaDerivadoError);
    expect(derivaciones).toHaveLength(1);
  });

  it.each([
    ['un usuario de área', { ...OPERADOR, rol: 'USUARIO_AREA', areaId: UNIDAD }, {}],
    ['quien indica una derivación de origen', OPERADOR, { desdeDerivacionId: CLAVE }],
  ])('deniega a %s y deja ACCESO_DENEGADO', async (_nombre, usuario, extra) => {
    const { caso, derivaciones, eventos } = armar();
    await expect(caso.ejecutar(orden({ usuario, ...extra }))).rejects.toBeInstanceOf(
      AccesoDenegadoError,
    );
    expect(derivaciones).toHaveLength(0);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      accion: 'ACCESO_DENEGADO',
      entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE },
      detalle: { motivo: 'SIN_PERMISO_DERIVAR' },
    });
  });

  it('si algo falla después de confirmar el documento, descarta el enlace', async () => {
    const { caso, pasos, historial } = armar();
    historial.registrar = async () => {
      throw new Error('el historial no responde');
    };
    await expect(caso.ejecutar(orden({ documentoTemporalId: TEMPORAL }))).rejects.toThrow(
      'el historial no responde',
    );
    expect(pasos).toContain('descartar:documentos/2026/03/doc-1');
  });

  it('con documento, lo confirma a nombre del usuario, lo guarda y deja su evento', async () => {
    const { caso, pasos, documentos, operaciones, eventos } = armar();
    const r = await caso.ejecutar(orden({ documentoTemporalId: TEMPORAL }));
    expect(pasos).toContain(`confirmar:${TEMPORAL}:${OPERADOR.id}`);
    expect(documentos).toMatchObject([
      { operacionId: operaciones[0]!.id, ruta: 'documentos/2026/03/doc-1' },
    ]);
    expect(r.derivaciones[0]!.documento).toEqual({
      nombre: 'proveido.pdf',
      tamanoBytes: 100,
      huella: '07'.repeat(32),
    });
    expect(eventos.map((e) => e.accion)).toEqual([
      'DOCUMENTO_DERIVACION_INCORPORADO',
      'EXPEDIENTE_DERIVADO',
    ]);
    expect(eventos[0]!.detalle).toEqual({
      operacionId: operaciones[0]!.id,
      documentoId: documentos[0]!.id,
      huella: '07'.repeat(32),
    });
  });
});
