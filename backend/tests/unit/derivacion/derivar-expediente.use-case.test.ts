// T033: derivar el ingreso (H1-E1 a E6; research D2, D3, D12, D14).
import { DerivarExpedienteUseCase } from '../../../src/modules/derivacion/application/derivar-expediente.use-case.js';
import { PoliticaDerivacion } from '../../../src/modules/derivacion/domain/politica-derivacion.js';
import {
  AccesoDenegadoError,
  AreaDestinoIgualOrigenError,
  AreaInactivaError,
  AtencionYaVigenteError,
  DatosInvalidosError,
  DerivacionCambioEstadoError,
  DerivacionMultipleNoPermitidaError,
  ExpedienteYaDerivadoError,
  NoEncontradoError,
  RecepcionNoConfirmadaError,
} from '../../../src/shared/errores.js';
import {
  ADMINISTRATIVO,
  armarPuertos,
  derivacionRegistrada,
  DIRECCION,
  DIRECTOR,
  EXPEDIENTE,
  INACTIVA,
  MESA,
  OPERADOR,
  reloj,
  SECRETARIA,
  SECRETARIO,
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

const armar = (
  resumen: Parameters<typeof armarPuertos>[0] = {},
  reglas: Partial<ConstructorParameters<typeof PoliticaDerivacion>[0]> = {},
) => {
  const p = armarPuertos(resumen);
  const caso = new DerivarExpedienteUseCase({
    ...p,
    politica: new PoliticaDerivacion({
      conocimientoDeriva: false,
      atencionSimultanea: false,
      ...reglas,
    }),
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

// T109: derivar desde un área (H3-E1 a E4, E6; FR-001, FR-016 a FR-018, D2).
describe('DerivarExpedienteUseCase (desde un área)', () => {
  const DESDE = '0192f0c0-0000-7000-8000-0000000000b1';
  const OTRA = '0192f0c0-0000-7000-8000-0000000000b2';
  const CLAVE_AREA = '0192f0c0-0000-7000-8000-00000000cc10';

  /** El ingreso ya derivado a Secretaría, que confirmó la recepción para atención. */
  const armarArea = (
    reglas: Parameters<typeof armar>[1] = {},
    propia: Parameters<typeof derivacionRegistrada>[0] = { id: DESDE, estado: 'RECIBIDA' },
  ) => {
    const a = armar({ derivadoEn: new Date('2026-03-02T15:00:00Z') }, reglas);
    a.derivaciones.push(
      derivacionRegistrada({
        recibidaEn: new Date('2026-03-02T16:00:00Z'),
        recibidaPor: SECRETARIO.id,
        ...propia,
      }),
    );
    return a;
  };
  const deArea = (extra: Record<string, unknown> = {}) =>
    orden({
      usuario: SECRETARIO,
      claveIdempotencia: CLAVE_AREA,
      desdeDerivacionId: DESDE,
      destinos: [{ areaId: UNIDAD, finalidad: 'ATENCION', indicaciones: 'Continuar el trámite.' }],
      ...extra,
    });

  it('crea la derivación nueva, cierra la propia como DERIVADA y deja un solo evento (H3-E1)', async () => {
    const { caso, derivaciones, eventos, operaciones } = armarArea();
    const r = await caso.ejecutar(deArea());
    expect(r.repetida).toBe(false);
    const nueva = derivaciones.find((d) => d.id !== DESDE)!;
    expect(nueva).toMatchObject({
      areaOrigenId: SECRETARIA,
      areaDestinoId: UNIDAD,
      derivaDesdeId: DESDE,
      areaSugeridaId: null,
      estado: 'PENDIENTE_RECEPCION',
      responsableId: SECRETARIO.id,
      esDevolucion: false,
    });
    expect(derivaciones.find((d) => d.id === DESDE)).toMatchObject({
      estado: 'DERIVADA',
      cerradaPor: SECRETARIO.id,
      cerradaEn: reloj.ahora(),
      cerradaPorDerivacionId: nueva.id,
      // Sus datos no cambian.
      indicaciones: 'Atender.',
      recibidaPor: SECRETARIO.id,
    });
    expect(operaciones).toMatchObject([{ tipo: 'DERIVACION', usuarioId: SECRETARIO.id }]);
    expect(r.derivaciones).toHaveLength(1);
    expect(r.cerrada).toMatchObject({
      id: DESDE,
      estado: 'DERIVADA',
      cerrada: { por: 'otro', porDerivacionId: nueva.id },
    });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      accion: 'EXPEDIENTE_DERIVADO',
      entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE },
      detalle: {
        derivacionId: nueva.id,
        areaOrigenId: SECRETARIA,
        areaDestinoId: UNIDAD,
        finalidad: 'ATENCION',
        cierraDerivacionId: DESDE,
      },
    });
  });

  it('no repite la revisión ni la marca de derivado, que son del ingreso', async () => {
    const { caso, pasos } = armarArea();
    await caso.ejecutar(deArea());
    expect(pasos).toEqual([
      'bloquear',
      'bloquearAreas',
      'insertar',
      'cambiarEstado:RECIBIDA->DERIVADA',
    ]);
  });

  it('Dirección deriva lo que recibió, como cualquier área', async () => {
    const { caso, derivaciones } = armarArea(
      {},
      { id: DESDE, estado: 'RECIBIDA', areaDestinoId: DIRECCION },
    );
    await caso.ejecutar(
      deArea({
        usuario: DIRECTOR,
        destinos: [{ areaId: SECRETARIA, finalidad: 'ATENCION', indicaciones: 'Aprobado.' }],
      }),
    );
    expect(derivaciones.find((d) => d.id === DESDE)!.estado).toBe('DERIVADA');
    expect(derivaciones.at(-1)).toMatchObject({
      areaOrigenId: DIRECCION,
      areaDestinoId: SECRETARIA,
    });
  });

  it('para conocimiento crea la nueva y la propia sigue RECIBIDA (H3-E6)', async () => {
    const { caso, derivaciones, pasos, eventos } = armarArea();
    const r = await caso.ejecutar(
      deArea({
        destinos: [{ areaId: UNIDAD, finalidad: 'CONOCIMIENTO', indicaciones: 'Para su nota.' }],
      }),
    );
    expect(derivaciones.find((d) => d.id === DESDE)!.estado).toBe('RECIBIDA');
    expect(derivaciones.at(-1)).toMatchObject({ derivaDesdeId: DESDE, finalidad: 'CONOCIMIENTO' });
    expect(pasos.some((p) => p.startsWith('cambiarEstado'))).toBe(false);
    expect(r.cerrada).toBeNull();
    expect(eventos[0]!.detalle).toMatchObject({ cierraDerivacionId: null });
  });

  it.each([
    ['ajena (destino de otra área)', { areaDestinoId: UNIDAD }],
    ['de otro expediente', { expedienteId: '0192f0c0-0000-7000-8000-000000000002' }],
  ])('una derivación %s se niega y se registra (H3-E3)', async (_nombre, propia) => {
    const { caso, derivaciones, eventos } = armarArea(
      {},
      { id: DESDE, estado: 'RECIBIDA', ...propia },
    );
    await expect(caso.ejecutar(deArea())).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(derivaciones).toHaveLength(1);
    expect(derivaciones[0]!.estado).toBe('RECIBIDA');
    expect(eventos).toMatchObject([
      { accion: 'ACCESO_DENEGADO', detalle: { motivo: 'SIN_PERMISO_DERIVAR' } },
    ]);
  });

  it('una derivación que no existe se niega como cualquier otra no habilitada', async () => {
    const { caso, derivaciones, eventos } = armarArea();
    await expect(caso.ejecutar(deArea({ desdeDerivacionId: OTRA }))).rejects.toBeInstanceOf(
      AccesoDenegadoError,
    );
    expect(derivaciones).toHaveLength(1);
    expect(eventos).toMatchObject([{ accion: 'ACCESO_DENEGADO' }]);
  });

  it('un usuario sin permiso no deriva, aunque conozca el id (H3-E3)', async () => {
    const { caso, derivaciones } = armarArea();
    await expect(
      caso.ejecutar(deArea({ usuario: { ...ADMINISTRATIVO, rol: 'ADMINISTRADOR_SISTEMA' } })),
    ).rejects.toBeInstanceOf(AccesoDenegadoError);
    await expect(caso.ejecutar(deArea({ usuario: ADMINISTRATIVO }))).rejects.toBeInstanceOf(
      AccesoDenegadoError,
    );
    expect(derivaciones).toHaveLength(1);
  });

  it('pendiente de recepción: RECEPCION_NO_CONFIRMADA y nada cambia (H3-E2)', async () => {
    const { caso, derivaciones, eventos } = armarArea(
      {},
      { id: DESDE, estado: 'PENDIENTE_RECEPCION', recibidaEn: null, recibidaPor: null },
    );
    await expect(caso.ejecutar(deArea())).rejects.toBeInstanceOf(RecepcionNoConfirmadaError);
    expect(derivaciones).toHaveLength(1);
    expect(eventos).toHaveLength(0);
  });

  it('el destino no puede ser su propia área (H3-E4, RN-03)', async () => {
    const { caso, derivaciones } = armarArea();
    await expect(
      caso.ejecutar(
        deArea({ destinos: [{ areaId: SECRETARIA, finalidad: 'ATENCION', indicaciones: 'x' }] }),
      ),
    ).rejects.toBeInstanceOf(AreaDestinoIgualOrigenError);
    expect(derivaciones).toHaveLength(1);
  });

  it('un área desactivada no se admite como destino (H3-E5)', async () => {
    const { caso, derivaciones } = armarArea();
    await expect(
      caso.ejecutar(
        deArea({ destinos: [{ areaId: INACTIVA, finalidad: 'ATENCION', indicaciones: 'x' }] }),
      ),
    ).rejects.toBeInstanceOf(AreaInactivaError);
    expect(derivaciones).toHaveLength(1);
    expect(derivaciones[0]!.estado).toBe('RECIBIDA');
  });

  it('varios destinos todavía no se admiten', async () => {
    const { caso } = armarArea();
    await expect(
      caso.ejecutar(
        deArea({
          destinos: [
            { areaId: UNIDAD, finalidad: 'ATENCION', indicaciones: 'x' },
            { areaId: MESA, finalidad: 'CONOCIMIENTO', indicaciones: 'y' },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(DerivacionMultipleNoPermitidaError);
  });

  it('si otra persona ya la derivó, 409 con el estado actual y sin registros (D2)', async () => {
    const { caso, derivaciones, eventos } = armarArea({}, { id: DESDE, estado: 'DERIVADA' });
    const error = await caso.ejecutar(deArea()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DerivacionCambioEstadoError);
    expect((error as DerivacionCambioEstadoError).estadoActual).toBe('DERIVADA');
    expect(derivaciones).toHaveLength(1);
    expect(eventos).toHaveLength(0);
  });

  it('si la actualización condicional pierde la carrera, 409 con el estado que ganó (D2)', async () => {
    const { caso, competidor } = armarArea();
    competidor.estado = 'DEVUELTA';
    const error = await caso.ejecutar(deArea()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DerivacionCambioEstadoError);
    expect((error as DerivacionCambioEstadoError).estadoActual).toBe('DEVUELTA');
  });

  it('la misma Idempotency-Key devuelve lo registrado sin cerrar dos veces', async () => {
    const { caso, derivaciones, eventos } = armarArea();
    const primera = await caso.ejecutar(deArea());
    const segunda = await caso.ejecutar(deArea());
    expect(segunda.repetida).toBe(true);
    expect(segunda.operacionId).toBe(primera.operacionId);
    expect(derivaciones).toHaveLength(2);
    expect(eventos).toHaveLength(1);
  });

  it('con FR-017 en no, otra atención vigente impide una segunda atención (D2, FR-017)', async () => {
    const { caso, derivaciones } = armarArea(
      { conocimientoDeriva: true },
      { id: DESDE, estado: 'RECIBIDA', finalidad: 'CONOCIMIENTO' },
    );
    derivaciones.push(
      derivacionRegistrada({ id: OTRA, areaDestinoId: DIRECCION, estado: 'RECIBIDA' }),
    );
    await expect(caso.ejecutar(deArea())).rejects.toBeInstanceOf(AtencionYaVigenteError);
    expect(derivaciones).toHaveLength(2);
  });

  it('con FR-017 en sí, la segunda atención se admite', async () => {
    const { caso, derivaciones } = armarArea(
      { conocimientoDeriva: true, atencionSimultanea: true },
      { id: DESDE, estado: 'RECIBIDA', finalidad: 'CONOCIMIENTO' },
    );
    derivaciones.push(
      derivacionRegistrada({ id: OTRA, areaDestinoId: DIRECCION, estado: 'RECIBIDA' }),
    );
    await caso.ejecutar(deArea());
    expect(derivaciones).toHaveLength(3);
    // Derivó desde conocimiento: no cierra la suya.
    expect(derivaciones.find((d) => d.id === DESDE)!.estado).toBe('RECIBIDA');
  });

  it('si algo falla después de confirmar el documento, descarta el enlace', async () => {
    const { caso, pasos, historial } = armarArea();
    historial.registrar = async () => {
      throw new Error('el historial no responde');
    };
    await expect(caso.ejecutar(deArea({ documentoTemporalId: TEMPORAL }))).rejects.toThrow(
      'el historial no responde',
    );
    expect(pasos).toContain('descartar:documentos/2026/03/doc-1');
  });
});
