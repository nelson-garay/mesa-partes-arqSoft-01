// T043 — Entregar una versión de subsanación al personal (D3, D4; FR-029, FR-033; ADR-030): el evento va
// ANTES de entregar; si el historial no responde, 503 AUDITORIA_NO_DISPONIBLE y ningún archivo; sin
// derivación vigente, ACCESO_DENEGADO sin revelar contenido; una huella que no coincide no se entrega.
import { DescargarDocumentoSubsanacionUseCase } from '../../../src/modules/observaciones/application/descargar-documento-subsanacion.js';
import type { DocumentoSubsanacion } from '../../../src/modules/observaciones/domain/observacion.repository.js';
import type { EventoObservacion } from '../../../src/modules/observaciones/domain/registro-historial.port.js';
import {
  AccesoDenegadoError,
  AuditoriaNoDisponibleError,
  DocumentoAlteradoError,
  NoEncontradoError,
} from '../../../src/shared/errores.js';
import { AREA, EXPEDIENTE, uow } from './dobles.js';

const SUBSANACION = '0192f0c0-0000-7000-8000-0000000005a1';
const DOCUMENTO = '0192f0c0-0000-7000-8000-00000000d0c1';
const HUELLA = Buffer.alloc(32, 9);

const documento: DocumentoSubsanacion = {
  id: DOCUMENTO,
  subsanacionId: SUBSANACION,
  expedienteId: EXPEDIENTE,
  orden: 1,
  accion: 'AGREGA',
  clase: 'DOCUMENTO',
  reemplazaDocumentoId: null,
  reemplazaOrigen: null,
  nombreOriginal: 'dni.pdf',
  tipoMime: 'application/pdf',
  tamanoBytes: 100,
  sha256: HUELLA,
  ruta: `documentos/2026/12/${DOCUMENTO}`,
  incorporadoEn: new Date('2026-12-11T15:00:00.000Z'),
};

function armar(
  o: {
    acceso?: boolean;
    sinDocumento?: boolean;
    fallaElHistorial?: boolean;
    alterado?: boolean;
  } = {},
) {
  const pasos: string[] = [];
  const eventos: EventoObservacion[] = [];
  const caso = new DescargarDocumentoSubsanacionUseCase({
    repositorio: { documento: async () => (o.sinDocumento ? null : documento) },
    acceso: {
      accesoDeArea: async () => ({
        datos: o.acceso ?? true,
        documentos: o.acceso ?? true,
      }),
    },
    expedientes: {
      obtener: async (id) => ({ id, codigo: 'EXP-2026-000001', tieneCorreo: false }),
    },
    archivos: {
      leerVerificado: async (ruta, sha256) => {
        pasos.push('leer');
        expect(ruta).toBe(documento.ruta);
        expect(sha256.equals(HUELLA)).toBe(true);
        if (o.alterado) throw new DocumentoAlteradoError(ruta, false);
        return Buffer.from('%PDF contenido');
      },
    },
    historial: {
      registrar: async (e) => {
        pasos.push(`evento:${e.accion}`);
        if (o.fallaElHistorial && e.accion === 'DOCUMENTO_SUBSANACION_DESCARGADO') {
          throw new Error('el historial no responde');
        }
        eventos.push(e);
      },
    },
    uow,
  });
  return { caso, pasos, eventos };
}

const pedir = { expedienteId: EXPEDIENTE, subsanacionId: SUBSANACION, documentoId: DOCUMENTO };
const usuario = { areaId: AREA };

describe('entrega con auditoría previa (D3)', () => {
  it('lee con la huella verificada, registra el evento y solo entonces entrega', async () => {
    const { caso, pasos, eventos } = armar();
    const r = await caso.ejecutar({ ...pedir, usuario });
    expect(pasos).toEqual(['leer', 'evento:DOCUMENTO_SUBSANACION_DESCARGADO']);
    expect(r).toMatchObject({ nombre: 'dni.pdf', tipoMime: 'application/pdf' });
    expect(r.contenido.toString()).toBe('%PDF contenido');
    expect(eventos[0]!.detalle).toMatchObject({
      subsanacionId: SUBSANACION,
      documentoId: DOCUMENTO,
      huella: HUELLA.toString('hex'),
    });
    expect(JSON.stringify(eventos)).not.toContain('contenido');
  });

  it('con el historial caído: 503 AUDITORIA_NO_DISPONIBLE y ningún archivo', async () => {
    const { caso } = armar({ fallaElHistorial: true });
    const error = await caso.ejecutar({ ...pedir, usuario }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AuditoriaNoDisponibleError);
    // El mensaje no revela la causa (queda en `cause` para el registro del servidor).
    expect(String((error as Error).message)).not.toContain('el historial no responde');
  });

  it('una huella que no coincide no se entrega y deja DOCUMENTO_ALTERADO', async () => {
    const { caso, eventos } = armar({ alterado: true });
    await expect(caso.ejecutar({ ...pedir, usuario })).rejects.toBeInstanceOf(
      DocumentoAlteradoError,
    );
    expect(eventos.map((e) => e.accion)).toEqual(['DOCUMENTO_ALTERADO']);
  });
});

describe('acceso (D4, FR-032)', () => {
  it('sin derivación vigente: ACCESO_DENEGADO registrado, sin leer el archivo', async () => {
    const { caso, pasos, eventos } = armar({ acceso: false });
    await expect(caso.ejecutar({ ...pedir, usuario })).rejects.toBeInstanceOf(AccesoDenegadoError);
    expect(pasos).toEqual(['evento:ACCESO_DENEGADO']);
    expect(eventos[0]!.detalle).toEqual({ motivo: 'SIN_DERIVACION_VIGENTE' });
  });

  it('un documento ajeno o inexistente es 404, sin leer ni registrar descarga', async () => {
    const { caso, pasos } = armar({ sinDocumento: true });
    await expect(caso.ejecutar({ ...pedir, usuario })).rejects.toBeInstanceOf(NoEncontradoError);
    expect(pasos).toEqual([]);
  });
});
