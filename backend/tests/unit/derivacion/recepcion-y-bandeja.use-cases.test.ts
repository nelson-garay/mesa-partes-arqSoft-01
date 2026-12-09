// T088: bandeja del área y confirmación de recepción (historia 2; FR-009 a FR-011, FR-013, FR-015,
// FR-026; research D2, D5, D7 y D12).
import { ConfirmarRecepcionUseCase } from '../../../src/modules/derivacion/application/confirmar-recepcion.use-case.js';
import { ConsultarBandejaUseCase } from '../../../src/modules/derivacion/application/consultar-bandeja.use-case.js';
import { ConsultarDerivacionUseCase } from '../../../src/modules/derivacion/application/consultar-derivacion.use-case.js';
import { ConsultarExpedienteAreaUseCase } from '../../../src/modules/derivacion/application/consultar-expediente-area.use-case.js';
import { DescargarDocumentoAreaUseCase } from '../../../src/modules/derivacion/application/descargar-documento-area.use-case.js';
import { DescargarDocumentoDerivacionUseCase } from '../../../src/modules/derivacion/application/descargar-documento-derivacion.use-case.js';
import {
  AccesoDenegadoError,
  DerivacionCambioEstadoError,
  DocumentoAlteradoError,
  NoEncontradoError,
  VoucherSoloAtencionError,
} from '../../../src/shared/errores.js';
import {
  ADMINISTRATIVO,
  armarPuertos,
  derivacionRegistrada,
  DOC_SOLICITUD,
  DOC_VOUCHER,
  EXPEDIENTE,
  OPERADOR,
  reloj,
  SECRETARIA,
  SECRETARIO,
  UNIDAD,
  uow,
} from './dobles.js';

const D1 = '0192f0c0-0000-7000-8000-0000000000b1';
const D2 = '0192f0c0-0000-7000-8000-0000000000b2';
const D3 = '0192f0c0-0000-7000-8000-0000000000b3';
const OPERACION = '0192f0c0-0000-7000-8000-0000000000b0';

/** Una sola llamada que debe fallar: devuelve el error para revisarlo. */
async function fallo(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
  } catch (e) {
    return e;
  }
  throw new Error('Se esperaba un error');
}

const denegaciones = (eventos: Array<{ accion: string; detalle: Record<string, unknown> }>) =>
  eventos.filter((e) => e.accion === 'ACCESO_DENEGADO').map((e) => e.detalle.motivo);

describe('ConfirmarRecepcionUseCase (H2-E3 a H2-E5)', () => {
  const armar = () => {
    const p = armarPuertos();
    p.derivaciones.push(derivacionRegistrada({ id: D1 }));
    return { ...p, caso: new ConfirmarRecepcionUseCase({ ...p, uow, reloj }) };
  };

  it('el área de destino la confirma bajo el bloqueo y queda el evento DERIVACION_RECIBIDA', async () => {
    const { caso, derivaciones, eventos, pasos } = armar();
    const r = await caso.ejecutar({ derivacionId: D1, usuario: SECRETARIO });
    expect(r).toMatchObject({
      id: D1,
      estado: 'RECIBIDA',
      recibida: { en: reloj.ahora(), por: 'otro' },
    });
    expect(derivaciones[0]).toMatchObject({ estado: 'RECIBIDA', recibidaPor: SECRETARIO.id });
    expect(pasos).toEqual(['bloquear', 'cambiarEstado:PENDIENTE_RECEPCION->RECIBIDA']);
    expect(eventos).toEqual([
      {
        accion: 'DERIVACION_RECIBIDA',
        entidad: { tipo: 'EXPEDIENTE', id: EXPEDIENTE, etiqueta: 'EXP-2026-000001' },
        detalle: { derivacionId: D1, areaId: SECRETARIA },
      },
    ]);
  });

  it('una ya recibida responde 409 con el estado actual y no registra nada (H2-E4)', async () => {
    const { caso, eventos } = armar();
    await caso.ejecutar({ derivacionId: D1, usuario: SECRETARIO });
    const error = await fallo(caso.ejecutar({ derivacionId: D1, usuario: SECRETARIO }));
    expect(error).toBeInstanceOf(DerivacionCambioEstadoError);
    expect((error as DerivacionCambioEstadoError).estadoActual).toBe('RECIBIDA');
    expect(eventos.filter((e) => e.accion === 'DERIVACION_RECIBIDA')).toHaveLength(1);
  });

  it('si otra persona cambió el estado entre la lectura y el UPDATE, 409 con ese estado (D2)', async () => {
    const { caso, competidor, eventos } = armar();
    competidor.estado = 'DEVUELTA';
    const error = await fallo(caso.ejecutar({ derivacionId: D1, usuario: SECRETARIO }));
    expect((error as DerivacionCambioEstadoError).estadoActual).toBe('DEVUELTA');
    expect(eventos).toEqual([]);
  });

  it('otra área: 403 y ACCESO_DENEGADO (H2-E5)', async () => {
    const { caso, eventos, derivaciones } = armar();
    const error = await fallo(caso.ejecutar({ derivacionId: D1, usuario: ADMINISTRATIVO }));
    expect(error).toBeInstanceOf(AccesoDenegadoError);
    expect(derivaciones[0]!.estado).toBe('PENDIENTE_RECEPCION');
    expect(denegaciones(eventos)).toEqual(['NO_ES_AREA_DESTINO']);
  });

  it('una derivación inexistente: 404', async () => {
    const { caso } = armar();
    await expect(caso.ejecutar({ derivacionId: D2, usuario: SECRETARIO })).rejects.toThrow(
      NoEncontradoError,
    );
  });
});

describe('ConsultarBandejaUseCase (H2-E1, FR-009, FR-010, FR-015)', () => {
  const armar = (conocimientoConfirma = true) => {
    const p = armarPuertos();
    p.derivaciones.push(
      derivacionRegistrada({ id: D1, creadaEn: new Date('2026-03-02T15:00:00Z') }),
      derivacionRegistrada({
        id: D2,
        finalidad: 'CONOCIMIENTO',
        creadaEn: new Date('2026-03-02T16:00:00Z'),
      }),
      derivacionRegistrada({
        id: D3,
        estado: 'DEVUELTA',
        cerradaEn: new Date(),
        cerradaPor: SECRETARIO.id,
        cerradaPorDerivacionId: D1,
        creadaEn: new Date('2026-03-01T15:00:00Z'),
      }),
      derivacionRegistrada({ id: OPERACION, areaDestinoId: UNIDAD }),
    );
    const caso = new ConsultarBandejaUseCase({ ...p, configuracion: { conocimientoConfirma } });
    return { ...p, caso };
  };
  const filtros = (extra = {}) => ({
    vista: 'PENDIENTES' as const,
    pagina: 1,
    tamano: 20,
    ...extra,
  });

  it('por defecto: lo pendiente de su área, de la más antigua a la más reciente, con su etiqueta', async () => {
    const { caso, filtrosBandeja } = armar();
    const r = await caso.ejecutar({ usuario: SECRETARIO, filtros: filtros() });
    expect(r.total).toBe(2);
    expect(r.elementos.map((e) => [e.id, e.finalidad])).toEqual([
      [D1, 'ATENCION'],
      [D2, 'CONOCIMIENTO'],
    ]);
    expect(r.elementos[0]).toMatchObject({
      expedienteCodigo: 'EXP-2026-000001',
      areaOrigen: { nombre: 'Mesa de Partes' },
      tipoTramite: 'Constancia de estudios',
      administrado: 'Ana Quispe',
      esDevolucion: false,
      estado: 'PENDIENTE_RECEPCION',
    });
    expect(filtrosBandeja[0]).toMatchObject({ areaId: SECRETARIA, conocimientoConfirma: true });
  });

  it('con FR-015 en false, las de conocimiento pendientes no figuran por defecto', async () => {
    const { caso, filtrosBandeja } = armar(false);
    const r = await caso.ejecutar({ usuario: SECRETARIO, filtros: filtros() });
    expect(r.elementos.map((e) => e.id)).toEqual([D1]);
    expect(filtrosBandeja[0]).toMatchObject({ conocimientoConfirma: false });
  });

  it('las cerradas llegan sin el nombre del administrado y los nombres se piden por lote', async () => {
    const { caso, pasos } = armar();
    const r = await caso.ejecutar({ usuario: SECRETARIO, filtros: filtros({ vista: 'TODAS' }) });
    expect(r.elementos.map((e) => [e.id, e.administrado])).toEqual([
      [D3, null],
      [D1, 'Ana Quispe'],
      [D2, 'Ana Quispe'],
    ]);
    // El tipo de trámite no es un dato personal: también en las cerradas.
    expect(r.elementos[0]!.tipoTramite).toBe('Constancia de estudios');
    expect(pasos.filter((p) => p.startsWith('resumenesPorIds'))).toEqual(['resumenesPorIds:1']);
  });

  it('una bandeja vacía no consulta a Recepción', async () => {
    const { caso, pasos } = armar();
    const r = await caso.ejecutar({
      usuario: { ...OPERADOR },
      filtros: filtros(),
    });
    expect(r).toEqual({ elementos: [], total: 0 });
    expect(pasos.some((p) => p.startsWith('resumenesPorIds'))).toBe(false);
  });
});

describe('ConsultarExpedienteAreaUseCase (H2-E2, FR-013, FR-026, research D5)', () => {
  const armar = (finalidad: 'ATENCION' | 'CONOCIMIENTO' = 'ATENCION') => {
    const p = armarPuertos();
    p.derivaciones.push(derivacionRegistrada({ id: D1, finalidad }));
    return { ...p, caso: new ConsultarExpedienteAreaUseCase({ ...p, uow }) };
  };

  it('con una derivación vigente de atención: datos, documentos, voucher y sus derivaciones', async () => {
    const { caso, consultas } = armar();
    const r = await caso.ejecutar({ expedienteId: EXPEDIENTE, usuario: SECRETARIO });
    expect(r.expediente.administrado.nombres).toBe('Ana');
    expect(r.expediente.documentos.map((d) => d.id)).toEqual([DOC_SOLICITUD, DOC_VOUCHER]);
    expect(r.expediente.sinVoucher).toBe(false);
    expect(r.derivacionesVigentes.map((d) => d.id)).toEqual([D1]);
    // Recepción registra EXPEDIENTE_CONSULTADO con origen DERIVACION y la derivación que lo permite.
    expect(consultas).toEqual([{ derivacionIds: [D1] }]);
  });

  it('solo de conocimiento: sin el voucher ni la constancia "sin voucher"', async () => {
    const { caso } = armar('CONOCIMIENTO');
    const r = await caso.ejecutar({ expedienteId: EXPEDIENTE, usuario: SECRETARIO });
    expect(r.expediente.documentos.map((d) => d.id)).toEqual([DOC_SOLICITUD]);
    expect(r.expediente).not.toHaveProperty('sinVoucher');
  });

  it('sin una derivación vigente: 403 SIN_DERIVACION_VIGENTE y ACCESO_DENEGADO, sin consultar', async () => {
    const { caso, eventos, consultas } = armar();
    const error = await fallo(caso.ejecutar({ expedienteId: EXPEDIENTE, usuario: ADMINISTRATIVO }));
    expect((error as AccesoDenegadoError).codigo).toBe('SIN_DERIVACION_VIGENTE');
    expect(denegaciones(eventos)).toEqual(['SIN_DERIVACION_VIGENTE']);
    expect(consultas).toEqual([]);
  });

  it('una derivación ya cerrada no da acceso', async () => {
    const p = armarPuertos();
    p.derivaciones.push(
      derivacionRegistrada({
        id: D1,
        estado: 'DEVUELTA',
        cerradaEn: new Date(),
        cerradaPor: SECRETARIO.id,
        cerradaPorDerivacionId: D2,
      }),
    );
    const caso = new ConsultarExpedienteAreaUseCase({ ...p, uow });
    await expect(caso.ejecutar({ expedienteId: EXPEDIENTE, usuario: SECRETARIO })).rejects.toThrow(
      AccesoDenegadoError,
    );
  });

  it('un expediente inexistente: 404', async () => {
    const { caso } = armar();
    await expect(caso.ejecutar({ expedienteId: D3, usuario: SECRETARIO })).rejects.toThrow(
      NoEncontradoError,
    );
  });
});

describe('DescargarDocumentoAreaUseCase (H2-E2, research D5)', () => {
  const armar = (finalidad: 'ATENCION' | 'CONOCIMIENTO' = 'ATENCION') => {
    const p = armarPuertos();
    p.derivaciones.push(derivacionRegistrada({ id: D1, finalidad }));
    return { ...p, caso: new DescargarDocumentoAreaUseCase({ ...p, uow }) };
  };
  const pedir = (documentoId: string, usuario = SECRETARIO) => ({
    expedienteId: EXPEDIENTE,
    documentoId,
    usuario,
  });

  it('con derivación vigente descarga por Recepción, que registra la descarga', async () => {
    const { caso, descargas, eventos } = armar();
    const r = await caso.ejecutar(pedir(DOC_SOLICITUD));
    expect(r.nombre).toBe('solicitud.pdf');
    expect(descargas).toEqual([
      { expedienteId: EXPEDIENTE, documentoId: DOC_SOLICITUD, derivacionIds: [D1] },
    ]);
    expect(eventos).toEqual([]);
  });

  it('atención descarga el voucher', async () => {
    const { caso, descargas } = armar();
    await caso.ejecutar(pedir(DOC_VOUCHER));
    expect(descargas).toHaveLength(1);
  });

  it('conocimiento: el voucher responde VOUCHER_SOLO_ATENCION y ACCESO_DENEGADO', async () => {
    const { caso, descargas, eventos } = armar('CONOCIMIENTO');
    await expect(caso.ejecutar(pedir(DOC_VOUCHER))).rejects.toThrow(VoucherSoloAtencionError);
    expect(descargas).toEqual([]);
    expect(denegaciones(eventos)).toEqual(['VOUCHER_SOLO_ATENCION']);
    // Los demás documentos sí.
    await caso.ejecutar(pedir(DOC_SOLICITUD));
    expect(descargas).toHaveLength(1);
  });

  it('sin derivación vigente: 403 y ACCESO_DENEGADO, sin leer el archivo', async () => {
    const { caso, descargas, eventos } = armar();
    const error = await fallo(caso.ejecutar(pedir(DOC_SOLICITUD, ADMINISTRATIVO)));
    expect((error as AccesoDenegadoError).codigo).toBe('SIN_DERIVACION_VIGENTE');
    expect(descargas).toEqual([]);
    expect(denegaciones(eventos)).toEqual(['SIN_DERIVACION_VIGENTE']);
  });

  it('un documento de otro expediente: 404', async () => {
    const { caso } = armar();
    await expect(caso.ejecutar(pedir(D3))).rejects.toThrow(NoEncontradoError);
  });
});

describe('ConsultarDerivacionUseCase (registro de la actuación, FR-026)', () => {
  const armar = () => {
    const p = armarPuertos();
    p.derivaciones.push(derivacionRegistrada({ id: D1 }));
    return { ...p, caso: new ConsultarDerivacionUseCase({ ...p, uow }) };
  };

  it('la ven el área de destino y la de origen', async () => {
    const { caso } = armar();
    expect((await caso.ejecutar({ derivacionId: D1, usuario: SECRETARIO })).id).toBe(D1);
    expect((await caso.ejecutar({ derivacionId: D1, usuario: OPERADOR })).id).toBe(D1);
  });

  it('otra área: 403 y ACCESO_DENEGADO', async () => {
    const { caso, eventos } = armar();
    await expect(caso.ejecutar({ derivacionId: D1, usuario: ADMINISTRATIVO })).rejects.toThrow(
      AccesoDenegadoError,
    );
    expect(denegaciones(eventos)).toEqual(['AREA_NO_PARTICIPA']);
  });
});

describe('DescargarDocumentoDerivacionUseCase (FR-005, FR-026)', () => {
  const armar = () => {
    const p = armarPuertos();
    p.derivaciones.push(derivacionRegistrada({ id: D1 }));
    p.documentos.push({
      id: '0192f0c0-0000-7000-8000-0000000000d9',
      operacionId: OPERACION,
      nombreOriginal: 'proveido.pdf',
      tipoMime: 'application/pdf',
      tamanoBytes: 13,
      sha256: Buffer.alloc(32, 9),
      ruta: 'documentos/2026/03/proveido',
      incorporadoEn: new Date(),
      incorporadoPor: OPERADOR.id,
    });
    return { ...p, caso: new DescargarDocumentoDerivacionUseCase({ ...p, uow }) };
  };

  it('el área de destino con su derivación vigente lo descarga verificado, con su evento', async () => {
    const { caso, eventos, pasos } = armar();
    const r = await caso.ejecutar({ operacionId: OPERACION, usuario: SECRETARIO });
    expect(r.nombre).toBe('proveido.pdf');
    expect(pasos).toContain('leer:documentos/2026/03/proveido');
    expect(eventos).toMatchObject([
      {
        accion: 'DOCUMENTO_DESCARGADO',
        detalle: { origen: 'DERIVACION', operacionId: OPERACION },
      },
    ]);
  });

  it('el área de origen sin una derivación vigente (Mesa de Partes ya derivó): 403', async () => {
    const { caso, eventos } = armar();
    const error = await fallo(caso.ejecutar({ operacionId: OPERACION, usuario: OPERADOR }));
    expect((error as AccesoDenegadoError).codigo).toBe('SIN_DERIVACION_VIGENTE');
    expect(denegaciones(eventos)).toEqual(['SIN_DERIVACION_VIGENTE']);
  });

  it('un área ajena: 403', async () => {
    const { caso } = armar();
    await expect(
      caso.ejecutar({ operacionId: OPERACION, usuario: ADMINISTRATIVO }),
    ).rejects.toThrow(AccesoDenegadoError);
  });

  it('huella alterada: DOCUMENTO_ALTERADO y no se entrega nada', async () => {
    const { caso, eventos, archivos } = armar();
    archivos.leerVerificado = async () => {
      throw new DocumentoAlteradoError('documentos/2026/03/proveido', false);
    };
    await expect(caso.ejecutar({ operacionId: OPERACION, usuario: SECRETARIO })).rejects.toThrow(
      DocumentoAlteradoError,
    );
    expect(eventos.map((e) => e.accion)).toEqual(['DOCUMENTO_ALTERADO']);
  });

  it('una operación sin documento: 404', async () => {
    const { caso } = armar();
    await expect(caso.ejecutar({ operacionId: D3, usuario: SECRETARIO })).rejects.toThrow(
      NoEncontradoError,
    );
  });
});
