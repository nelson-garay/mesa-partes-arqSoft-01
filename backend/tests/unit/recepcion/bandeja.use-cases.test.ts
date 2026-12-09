/**
 * T093: casos de uso de la bandeja del personal (US3), con puertos en memoria. El orden y los
 * filtros reales de la consulta se prueban contra Postgres en bandeja-virtual.test.ts.
 * T034 (003): acceso de Mesa de Partes a los documentos de un expediente derivado (FR-026, D6).
 */
import { ConsultarBandejaUseCase } from '../../../src/modules/recepcion/application/consultar-bandeja.use-case.js';
import { ConsultarExpedienteUseCase } from '../../../src/modules/recepcion/application/consultar-expediente.use-case.js';
import { DescargarDocumentoUseCase } from '../../../src/modules/recepcion/application/descargar-documento.use-case.js';
import { MarcarRevisadoUseCase } from '../../../src/modules/recepcion/application/marcar-revisado.use-case.js';
import { VerificarDocumentosUseCase } from '../../../src/modules/recepcion/application/verificar-documentos.use-case.js';
import type { EventoRecepcion } from '../../../src/modules/recepcion/domain/registro-historial.port.js';
import {
  DocumentoAlteradoError,
  DocumentosNoDisponiblesError,
  NoEncontradoError,
  ReglaNegocioError,
} from '../../../src/shared/errores.js';
import { relojEstado, reloj, sha, uow } from './kit-registro.js';

const ID = '0192f0c0-0000-7000-8000-000000000001';
const DOC = '0192f0c0-0000-7000-8000-0000000000d1';
const OPERADOR = { id: '0192f0c0-0000-7000-8000-0000000000a1' };
const MESA = '0192f0c0-0000-7000-8000-0000000000c1';

/** El puerto AccesoDocumentos en memoria: `vigente` es una devolución que está en el área. */
const acceso = (vigente = false) => ({
  tieneDerivacionVigente: async (expedienteId: string, areaId: string) =>
    vigente && expedienteId === ID && areaId === MESA,
});

const eventos = () => {
  const lista: EventoRecepcion[] = [];
  return { lista, historial: { registrar: async (e: EventoRecepcion) => void lista.push(e) } };
};

describe('MarcarRevisadoUseCase', () => {
  const armar = (canal: 'VIRTUAL' | 'PRESENCIAL', revisadoEn: Date | null = null) => {
    const marcados: Array<{ id: string; usuarioId: string; en: Date }> = [];
    const h = eventos();
    const caso = new MarcarRevisadoUseCase({
      expedientes: {
        obtenerCompleto: async (id: string) =>
          id === ID ? ({ id, codigo: 'EXP-2026-000001', canal, revisadoEn } as never) : null,
        marcarRevisado: async (id: string, usuarioId: string, en: Date) =>
          void marcados.push({ id, usuarioId, en }),
      },
      historial: h.historial,
      uow,
      reloj,
    });
    return { caso, marcados, eventos: h.lista };
  };

  it('marca un ingreso virtual: quién y cuándo, y deja INGRESO_REVISADO', async () => {
    const { caso, marcados, eventos } = armar('VIRTUAL');
    await caso.ejecutar({ id: ID, usuarioId: OPERADOR.id });
    expect(marcados).toEqual([{ id: ID, usuarioId: OPERADOR.id, en: relojEstado.ahora }]);
    expect(eventos.map((e) => e.accion)).toEqual(['INGRESO_REVISADO']);
    expect(eventos[0]!.entidad).toMatchObject({ tipo: 'EXPEDIENTE', id: ID });
  });

  it('un ingreso presencial responde NO_ES_VIRTUAL y no cambia nada', async () => {
    const { caso, marcados, eventos } = armar('PRESENCIAL');
    await expect(caso.ejecutar({ id: ID, usuarioId: OPERADOR.id })).rejects.toMatchObject({
      codigo: 'NO_ES_VIRTUAL',
    });
    await expect(caso.ejecutar({ id: ID, usuarioId: OPERADOR.id })).rejects.toBeInstanceOf(
      ReglaNegocioError,
    );
    expect(marcados).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });

  it('si ya estaba revisado no cambia nada (ni quién ni cuándo) y no repite el evento', async () => {
    const { caso, marcados, eventos } = armar('VIRTUAL', new Date('2026-03-01T12:00:00Z'));
    await caso.ejecutar({ id: ID, usuarioId: OPERADOR.id });
    expect(marcados).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });

  it('un expediente que no existe es NoEncontradoError', async () => {
    const { caso } = armar('VIRTUAL');
    await expect(
      caso.ejecutar({ id: '0192f0c0-0000-7000-8000-00000000ffff', usuarioId: OPERADOR.id }),
    ).rejects.toBeInstanceOf(NoEncontradoError);
  });

  it('siFalta marca un virtual sin revisar, dice que lo marcó y deja el evento', async () => {
    const { caso, marcados, eventos } = armar('VIRTUAL');
    await expect(caso.siFalta({ id: ID, usuarioId: OPERADOR.id })).resolves.toBe(true);
    expect(marcados).toHaveLength(1);
    expect(eventos.map((e) => e.accion)).toEqual(['INGRESO_REVISADO']);
    expect(eventos[0]!.detalle).toMatchObject({ origen: 'DERIVACION' });
  });

  it.each([
    ['ya revisado', 'VIRTUAL' as const, new Date('2026-03-01T12:00:00Z')],
    ['presencial', 'PRESENCIAL' as const, null],
  ])('siFalta no hace nada con un ingreso %s', async (_nombre, canal, revisadoEn) => {
    const { caso, marcados, eventos } = armar(canal, revisadoEn);
    await expect(caso.siFalta({ id: ID, usuarioId: OPERADOR.id })).resolves.toBe(false);
    expect(marcados).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });
});

describe('ConsultarBandejaUseCase', () => {
  const armar = () => {
    const consultas: unknown[] = [];
    const caso = new ConsultarBandejaUseCase({
      expedientes: {
        buscarBandeja: async (f: unknown) => {
          consultas.push(f);
          return { elementos: [], total: 0 };
        },
      },
    });
    return { caso, consultas };
  };

  it('por defecto pide los virtuales pendientes, primera página', async () => {
    const { caso, consultas } = armar();
    await caso.ejecutar({});
    expect(consultas[0]).toMatchObject({
      canal: 'VIRTUAL',
      revision: 'PENDIENTE',
      pagina: 1,
      tamano: 20,
    });
  });

  it('pasa los filtros de canal, revisión, rango de fechas, tipo y código', async () => {
    const { caso, consultas } = armar();
    await caso.ejecutar({
      canal: 'PRESENCIAL',
      revision: 'TODOS',
      desde: '2026-03-01',
      hasta: '2026-03-31',
      tipoTramiteId: ID,
      codigo: 'EXP-2026-0001',
      pagina: 2,
      tamano: 50,
    });
    expect(consultas[0]).toEqual({
      canal: 'PRESENCIAL',
      revision: 'TODOS',
      desde: '2026-03-01',
      hasta: '2026-03-31',
      tipoTramiteId: ID,
      codigo: 'EXP-2026-0001',
      pagina: 2,
      tamano: 50,
    });
  });

  it('pasa el filtro "por derivar" y el canal TODOS (003)', async () => {
    const { caso, consultas } = armar();
    await caso.ejecutar({ canal: 'TODOS', revision: 'TODOS', derivacion: 'PENDIENTE' });
    expect(consultas[0]).toMatchObject({
      canal: 'TODOS',
      revision: 'TODOS',
      derivacion: 'PENDIENTE',
    });
  });

  it('un rango con "desde" posterior a "hasta" es una entrada inválida', async () => {
    const { caso, consultas } = armar();
    await expect(caso.ejecutar({ desde: '2026-04-01', hasta: '2026-03-01' })).rejects.toMatchObject(
      { codigo: 'ENTRADA_INVALIDA' },
    );
    expect(consultas).toHaveLength(0);
  });
});

describe('DescargarDocumentoUseCase', () => {
  const contenido = Buffer.from('%PDF-1.4 contenido');
  const documento = {
    id: DOC,
    expedienteId: ID,
    expedienteCodigo: 'EXP-2026-000001',
    clase: 'SOLICITUD' as const,
    nombreOriginal: 'solicitud.pdf',
    tipoMime: 'application/pdf' as const,
    sha256: sha(contenido),
    ruta: `documentos/2026/03/${DOC}`,
    derivadoEn: null as Date | null,
  };

  const armar = (leer: () => Promise<Buffer>, derivado = false, vigente = false) => {
    const orden: string[] = [];
    const h = eventos();
    const caso = new DescargarDocumentoUseCase({
      expedientes: {
        obtenerDocumento: async (e: string, d: string) =>
          e === ID && d === DOC
            ? { ...documento, derivadoEn: derivado ? new Date('2026-03-02T14:00:00Z') : null }
            : null,
      },
      accesoDocumentos: acceso(vigente),
      almacen: {
        leerVerificado: async () => {
          orden.push('verificar');
          return leer();
        },
      },
      historial: {
        registrar: async (e: EventoRecepcion) => {
          orden.push(e.accion);
          h.lista.push(e);
        },
      },
      uow,
    });
    return { caso, orden, eventos: h.lista };
  };

  it('verifica la huella ANTES de devolver el contenido y registra DOCUMENTO_DESCARGADO', async () => {
    const { caso, orden, eventos } = armar(async () => contenido);
    const r = await caso.ejecutar({ expedienteId: ID, documentoId: DOC });
    expect(r.contenido.equals(contenido)).toBe(true);
    expect(r).toMatchObject({ nombre: 'solicitud.pdf', tipoMime: 'application/pdf' });
    expect(r.sha256.equals(documento.sha256)).toBe(true);
    expect(orden).toEqual(['verificar', 'DOCUMENTO_DESCARGADO']);
    expect(eventos[0]!.detalle).toMatchObject({ documentoId: DOC });
  });

  it('si la huella no coincide, registra DOCUMENTO_ALTERADO y no devuelve contenido', async () => {
    const { caso, eventos } = armar(async () => {
      throw new DocumentoAlteradoError(documento.ruta, false);
    });
    await expect(caso.ejecutar({ expedienteId: ID, documentoId: DOC })).rejects.toBeInstanceOf(
      DocumentoAlteradoError,
    );
    expect(eventos.map((e) => e.accion)).toEqual(['DOCUMENTO_ALTERADO']);
    expect(eventos[0]!.detalle).toMatchObject({ documentoId: DOC, faltante: false });
  });

  it('un archivo borrado también es DOCUMENTO_ALTERADO, marcado como faltante', async () => {
    const { caso, eventos } = armar(async () => {
      throw new DocumentoAlteradoError(documento.ruta, true);
    });
    await expect(caso.ejecutar({ expedienteId: ID, documentoId: DOC })).rejects.toBeInstanceOf(
      DocumentoAlteradoError,
    );
    expect(eventos[0]!.detalle).toMatchObject({ faltante: true });
  });

  it('un documento que no es de ese expediente es NoEncontradoError', async () => {
    const { caso, orden } = armar(async () => contenido);
    await expect(
      caso.ejecutar({ expedienteId: ID, documentoId: '0192f0c0-0000-7000-8000-00000000ffff' }),
    ).rejects.toBeInstanceOf(NoEncontradoError);
    expect(orden).toHaveLength(0);
  });

  it('derivado sin devolución: no se lee el archivo y queda ACCESO_DENEGADO (003)', async () => {
    const { caso, orden, eventos } = armar(async () => contenido, true);
    await expect(
      caso.ejecutar({ expedienteId: ID, documentoId: DOC, areaId: MESA }),
    ).rejects.toBeInstanceOf(DocumentosNoDisponiblesError);
    expect(orden).toEqual(['ACCESO_DENEGADO']);
    expect(eventos[0]).toMatchObject({
      entidad: { tipo: 'EXPEDIENTE', id: ID },
      detalle: { motivo: 'DOCUMENTOS_NO_DISPONIBLES', documentoId: DOC },
    });
  });

  it('derivado con una devolución vigente en su área: descarga (003)', async () => {
    const { caso, orden } = armar(async () => contenido, true, true);
    const r = await caso.ejecutar({ expedienteId: ID, documentoId: DOC, areaId: MESA });
    expect(r.contenido.equals(contenido)).toBe(true);
    expect(orden).toEqual(['verificar', 'DOCUMENTO_DESCARGADO']);
  });
});

describe('ConsultarExpedienteUseCase: documentos disponibles (003)', () => {
  const armar = (derivadoEn: Date | null, vigente: boolean) =>
    new ConsultarExpedienteUseCase({
      expedientes: {
        obtenerCompleto: async () =>
          ({ id: ID, codigo: 'EXP-2026-000001', canal: 'VIRTUAL', derivadoEn }) as never,
      },
      notificador: { enviosDe: async () => [] },
      usuarios: { nombresDeUsuario: async () => new Map() },
      accesoDocumentos: acceso(vigente),
      historial: eventos().historial,
      uow,
    });
  const en = new Date('2026-03-02T14:00:00Z');

  it.each([
    ['sin derivar', null, false, true],
    ['derivado sin devolución', en, false, false],
    ['derivado con devolución vigente', en, true, true],
  ])('%s', async (_nombre, derivadoEn, vigente, disponibles) => {
    const r = await armar(derivadoEn, vigente).ejecutar(ID, MESA);
    expect(r.documentosDisponibles).toBe(disponibles);
  });
});

describe('VerificarDocumentosUseCase', () => {
  const bueno = Buffer.from('bueno');
  const doc = (n: number, contenido: Buffer) => ({
    id: `0192f0c0-0000-7000-8000-0000000000e${n}`,
    ruta: `documentos/2026/03/doc-${n}`,
    sha256: sha(contenido),
  });

  it('separa alterados, faltantes y huérfanos, y no borra nada', async () => {
    const docs = [doc(1, bueno), doc(2, bueno), doc(3, bueno)];
    const enDisco = new Map<string, Buffer>([
      [docs[0]!.ruta, bueno],
      [docs[1]!.ruta, Buffer.from('cambiado')],
      ['documentos/2026/03/sin-fila', Buffer.from('x')],
    ]);
    const h = eventos();
    const caso = new VerificarDocumentosUseCase({
      expedientes: { todosLosDocumentos: async () => docs },
      // Sin documentos de derivación: el resultado es el de siempre.
      documentosExternos: { todosLosDocumentos: async () => [] },
      almacen: {
        leerVerificado: async (ruta: string, huella: Buffer) => {
          const b = enDisco.get(ruta);
          if (!b) throw new DocumentoAlteradoError(ruta, true);
          if (!sha(b).equals(huella)) throw new DocumentoAlteradoError(ruta, false);
          return b;
        },
        recorrerDocumentos: async function* () {
          yield* enDisco.keys();
        },
      },
      historial: h.historial,
      uow,
    });
    const r = await caso.ejecutar();
    expect(r).toEqual({
      verificados: 3,
      alterados: [docs[1]!.ruta],
      faltantes: [docs[2]!.ruta],
      huerfanos: ['documentos/2026/03/sin-fila'],
    });
    // El caso de uso no recibe ninguna operación de borrado: no puede borrar.
    expect(Object.keys((caso as unknown as { deps: { almacen: object } }).deps.almacen)).toEqual([
      'leerVerificado',
      'recorrerDocumentos',
    ]);
    expect(h.lista).toHaveLength(1);
    expect(h.lista[0]).toMatchObject({
      accion: 'DOCUMENTOS_VERIFICADOS',
      actor: { tipo: 'SISTEMA' },
      detalle: {
        verificados: 3,
        alterados: [docs[1]!.ruta],
        faltantes: [docs[2]!.ruta],
        huerfanos: ['documentos/2026/03/sin-fila'],
      },
    });
  });

  // T177 (FR-033 de 003): los documentos de derivación entran en la misma verificación.
  describe('con documentos de derivación (puerto DocumentosExternos)', () => {
    const derivacion = (n: number, contenido: Buffer) => ({
      ruta: `documentos/2026/03/derivacion-${n}`,
      sha256: sha(contenido),
    });

    function armar(
      propios: ReturnType<typeof doc>[],
      externos: ReturnType<typeof derivacion>[],
      enDisco: Map<string, Buffer>,
    ) {
      const h = eventos();
      const caso = new VerificarDocumentosUseCase({
        expedientes: { todosLosDocumentos: async () => propios },
        documentosExternos: { todosLosDocumentos: async () => externos },
        almacen: {
          leerVerificado: async (ruta: string, huella: Buffer) => {
            const b = enDisco.get(ruta);
            if (!b) throw new DocumentoAlteradoError(ruta, true);
            if (!sha(b).equals(huella)) throw new DocumentoAlteradoError(ruta, false);
            return b;
          },
          recorrerDocumentos: async function* () {
            yield* enDisco.keys();
          },
        },
        historial: h.historial,
        uow,
      });
      return { caso, h };
    }

    it('un archivo con registro de derivación no es huérfano y cuenta como verificado', async () => {
      const propio = doc(1, bueno);
      const externo = derivacion(1, bueno);
      const { caso } = armar(
        [propio],
        [externo],
        new Map([
          [propio.ruta, bueno],
          [externo.ruta, bueno],
        ]),
      );
      expect(await caso.ejecutar()).toEqual({
        verificados: 2,
        alterados: [],
        faltantes: [],
        huerfanos: [],
      });
    });

    it('informa alterado y faltante de derivación junto con los de Recepción, y el huérfano real', async () => {
      const propio = doc(1, bueno);
      const alterado = derivacion(1, bueno);
      const faltante = derivacion(2, bueno);
      const { caso, h } = armar(
        [propio],
        [alterado, faltante],
        new Map([
          [propio.ruta, Buffer.from('cambiado')],
          [alterado.ruta, Buffer.from('cambiado')],
          ['documentos/2026/03/sin-fila', Buffer.from('x')],
        ]),
      );
      const r = await caso.ejecutar();
      expect(r).toEqual({
        verificados: 3,
        alterados: [propio.ruta, alterado.ruta],
        faltantes: [faltante.ruta],
        huerfanos: ['documentos/2026/03/sin-fila'],
      });
      expect(h.lista).toHaveLength(1);
      expect(h.lista[0]).toMatchObject({ accion: 'DOCUMENTOS_VERIFICADOS', detalle: r });
    });
  });
});
