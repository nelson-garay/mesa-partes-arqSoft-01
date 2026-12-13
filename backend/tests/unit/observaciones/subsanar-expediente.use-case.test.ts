// T039 — SubsanarExpedienteUseCase con dobles (B3, B8 a B13; FR-018 a FR-026, SC-006, SC-010): éxito,
// repetición, sin observación vigente, archivado, reemplazo no vigente, todo o nada y el rechazo de un
// archivo descarta lo que se había confirmado. El actor es el administrado y nunca se registra la clave.
import { SubsanarExpedienteUseCase } from '../../../src/modules/observaciones/application/subsanar-expediente.js';
import {
  ArchivoRechazadoError,
  DatosInvalidosError,
  EnvioInvalidoError,
  ExpedienteArchivadoError,
  NoEncontradoError,
  ReemplazoNoVigenteError,
  SinObservacionVigenteError,
} from '../../../src/shared/errores.js';
import { EXPEDIENTE } from './dobles.js';
import {
  archivo,
  armarSubsanar,
  CLAVE_SUBSANACION,
  DOC_PRESENTADO,
  DOC_VOUCHER,
  DUENO,
  type OpcionesSubsanar,
} from './dobles-subsanar.js';

const entrada = (sobre: Partial<Parameters<SubsanarExpedienteUseCase['presentar']>[0]> = {}) => ({
  expediente: { id: EXPEDIENTE, codigo: 'EXP-2026-000001' },
  claveIdempotencia: CLAVE_SUBSANACION,
  declaraciones: [
    { accion: 'AGREGA' as const },
    { accion: 'REEMPLAZA' as const, reemplazaDocumentoId: DOC_PRESENTADO },
  ],
  archivos: [archivo(1), archivo(2)],
  duenoEfimero: DUENO,
  ...sobre,
});

const armar = (o: OpcionesSubsanar = {}) => {
  const d = armarSubsanar(o);
  return { ...d, caso: new SubsanarExpedienteUseCase(d.deps) };
};

describe('subsanación válida (B3)', () => {
  it('guarda la subsanación y sus dos documentos, y deja los eventos con el administrado como actor', async () => {
    const { caso, subsanaciones, documentos, eventos } = armar();
    const r = await caso.presentar(entrada());

    expect(r).toMatchObject({ tipo: 'RECIBIDA', repetida: false });
    expect(r.documentos.map((d) => d.accion)).toEqual(['AGREGA', 'REEMPLAZA']);
    expect(subsanaciones).toHaveLength(1);
    expect(documentos.map((d) => [d.orden, d.accion, d.clase, d.reemplazaOrigen])).toEqual([
      [1, 'AGREGA', 'DOCUMENTO', null],
      [2, 'REEMPLAZA', 'SOLICITUD', 'RECEPCION'],
    ]);
    // El id del documento es el último tramo de su ruta (CHECK de la migración 013).
    for (const d of documentos) expect(d.ruta.endsWith(d.id)).toBe(true);

    // Primero los documentos y al final la subsanación (ADR-030, punto 3).
    expect(eventos.map((e) => e.evento.accion)).toEqual([
      'DOCUMENTO_SUBSANACION_INCORPORADO',
      'DOCUMENTO_SUBSANACION_REEMPLAZADO',
      'SUBSANACION_RECIBIDA',
    ]);
    for (const e of eventos) {
      expect(e.actor).toEqual({ tipo: 'ADMINISTRADO', nombreUsuario: 'DNI 12345678' });
    }
    expect(eventos[2]!.evento.detalle).toMatchObject({
      documentos: 2,
      agregados: 1,
      reemplazados: 1,
    });
    expect(eventos[1]!.evento.detalle).toMatchObject({
      reemplazaDocumentoId: DOC_PRESENTADO,
      reemplazaOrigen: 'RECEPCION',
    });
  });

  it('valida los archivos antes de la transacción y toma el bloqueo antes de confirmar', async () => {
    const { caso, pasos } = armar();
    await caso.presentar(entrada());
    expect(pasos.indexOf('validar:subsanacion-2.pdf')).toBeLessThan(pasos.indexOf('uow'));
    expect(pasos.indexOf('bloquear')).toBeGreaterThan(pasos.indexOf('uow'));
    expect(pasos.indexOf('bloquear')).toBeLessThan(pasos.indexOf('confirmar'));
  });

  it('el historial no lleva la clave ni el contenido de los archivos', async () => {
    const { caso, eventos } = armar();
    await caso.presentar(entrada());
    const texto = JSON.stringify(eventos);
    expect(texto).not.toMatch(/clave|token|password|contenido/i);
  });
});

describe('repetición con la misma Idempotency-Key (B12, FR-026)', () => {
  it('devuelve la subsanación ya registrada, sin duplicar documentos ni eventos', async () => {
    const { caso, subsanaciones, documentos, eventos } = armar();
    const a = await caso.presentar(entrada());
    const b = await caso.presentar(entrada());
    expect(b).toMatchObject({ repetida: true, subsanacionId: a.subsanacionId });
    expect(b.documentos).toEqual(a.documentos);
    expect(subsanaciones).toHaveLength(1);
    expect(documentos).toHaveLength(2);
    expect(eventos).toHaveLength(3);
  });
});

describe('reglas (B8, B9)', () => {
  it('sin observación vigente: SIN_OBSERVACION_VIGENTE y nada incorporado', async () => {
    const { caso, documentos, enlaces } = armar({ sinObservacion: true });
    await expect(caso.presentar(entrada())).rejects.toBeInstanceOf(SinObservacionVigenteError);
    expect(documentos).toHaveLength(0);
    expect(enlaces.size).toBe(0);
  });

  it('expediente archivado: EXPEDIENTE_ARCHIVADO', async () => {
    const { caso, subsanaciones } = armar({ archivado: true });
    await expect(caso.presentar(entrada())).rejects.toBeInstanceOf(ExpedienteArchivadoError);
    expect(subsanaciones).toHaveLength(0);
  });

  it('reemplazo no vigente: REEMPLAZO_NO_VIGENTE y se rechaza todo el envío', async () => {
    const { caso, subsanaciones, documentos, enlaces } = armar();
    await expect(
      caso.presentar(
        entrada({
          declaraciones: [
            { accion: 'AGREGA' },
            { accion: 'REEMPLAZA', reemplazaDocumentoId: '0192f0c0-0000-7000-8000-0000000fffff' },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(ReemplazoNoVigenteError);
    expect(subsanaciones).toHaveLength(0);
    expect(documentos).toHaveLength(0);
    expect(enlaces.size).toBe(0);
  });

  it('una segunda subsanación que reemplaza lo ya reemplazado no es vigente', async () => {
    const { caso } = armar();
    await caso.presentar(entrada());
    // La observación quedó cerrada: la segunda, aun con otra clave, ya no tiene qué subsanar.
    await expect(
      caso.presentar(
        entrada({
          claveIdempotencia: '0192f0c0-0000-7000-8000-00000000dd02',
          declaraciones: [{ accion: 'REEMPLAZA', reemplazaDocumentoId: DOC_PRESENTADO }],
          archivos: [archivo(3)],
        }),
      ),
    ).rejects.toBeInstanceOf(SinObservacionVigenteError);
  });

  it('un reemplazo del voucher es válido: los documentos presentados se reemplazan todos', async () => {
    const { caso, documentos } = armar();
    await caso.presentar(
      entrada({
        declaraciones: [{ accion: 'REEMPLAZA', reemplazaDocumentoId: DOC_VOUCHER }],
        archivos: [archivo(1)],
      }),
    );
    expect(documentos[0]).toMatchObject({ clase: 'VOUCHER', reemplazaDocumentoId: DOC_VOUCHER });
  });

  it('expediente inexistente: no encontrado, sin tocar archivos', async () => {
    const { caso, pasos } = armar({ expedienteInexistente: true });
    await expect(caso.presentar(entrada())).rejects.toBeInstanceOf(NoEncontradoError);
    expect(pasos).toEqual([]);
  });
});

describe('forma del envío (B10)', () => {
  it.each([
    ['sin archivos', { archivos: [], declaraciones: [] }, DatosInvalidosError],
    [
      'más archivos que el máximo',
      {
        archivos: [archivo(1), archivo(2), archivo(3), archivo(4)],
        declaraciones: [
          { accion: 'AGREGA' as const },
          { accion: 'AGREGA' as const },
          { accion: 'AGREGA' as const },
          { accion: 'AGREGA' as const },
        ],
      },
      DatosInvalidosError,
    ],
    [
      'declaraciones que no cuadran',
      { declaraciones: [{ accion: 'AGREGA' as const }] },
      DatosInvalidosError,
    ],
    [
      'un archivo repetido dentro del envío',
      { archivos: [archivo(1), { ...archivo(2), sha256: archivo(1).sha256 }] },
      EnvioInvalidoError,
    ],
  ])('%s se rechaza antes de tocar archivos ni base', async (_nombre, sobre, error) => {
    const { caso, pasos } = armar();
    await expect(caso.presentar(entrada(sobre))).rejects.toBeInstanceOf(error);
    expect(pasos).toEqual([]);
  });

  it('el archivo repetido tiene su propio código ARCHIVO_REPETIDO', async () => {
    const { caso } = armar();
    await expect(
      caso.presentar(
        entrada({ archivos: [archivo(1), { ...archivo(2), sha256: archivo(1).sha256 }] }),
      ),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_REPETIDO' });
  });
});

describe('todo o nada (B7, B13; FR-026, SC-006)', () => {
  it('un archivo rechazado por su contenido no incorpora nada ni abre la transacción', async () => {
    const { caso, pasos, subsanaciones, documentos } = armar({ rechazaElArchivo: 1 });
    await expect(caso.presentar(entrada())).rejects.toBeInstanceOf(ArchivoRechazadoError);
    expect(pasos).not.toContain('uow');
    expect(subsanaciones).toHaveLength(0);
    expect(documentos).toHaveLength(0);
  });

  it('si falla la confirmación del segundo, no queda nada y se quita el enlace del primero', async () => {
    const { caso, subsanaciones, documentos, eventos, enlaces, descartados } = armar({
      fallaAlConfirmar: 1,
    });
    await expect(caso.presentar(entrada())).rejects.toThrow('el disco no responde');
    expect(subsanaciones).toHaveLength(0);
    expect(documentos).toHaveLength(0);
    expect(eventos).toHaveLength(0);
    expect(descartados).toHaveLength(1);
    expect(enlaces.size).toBe(0);
  });

  it('si el historial no responde, no queda subsanación ni archivos en documentos/', async () => {
    const { caso, subsanaciones, documentos, enlaces, descartados } = armar({
      fallaElHistorial: true,
    });
    await expect(caso.presentar(entrada())).rejects.toThrow('el historial no responde');
    expect(subsanaciones).toHaveLength(0);
    expect(documentos).toHaveLength(0);
    expect(descartados).toHaveLength(2);
    expect(enlaces.size).toBe(0);
  });
});
