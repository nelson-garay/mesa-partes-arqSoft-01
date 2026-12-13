// Dobles de los puertos de la subsanación (T039). Una unidad de trabajo en memoria revierte lo
// guardado si la función lanza, para comprobar el «todo o nada» (FR-026) sin base de datos.
import { ArchivoRechazadoError, ObservacionYaVigenteError } from '../../../src/shared/errores.js';
import type { ConsultaExpedientes } from '../../../src/modules/observaciones/domain/consulta-expedientes.port.js';
import type {
  DocumentoSubsanacion,
  Subsanacion,
} from '../../../src/modules/observaciones/domain/observacion.repository.js';
import type { EventoObservacion } from '../../../src/modules/observaciones/domain/registro-historial.port.js';
import { Observacion } from '../../../src/modules/observaciones/domain/observacion.js';
import { AREA, EXPEDIENTE, reloj, USUARIO } from './dobles.js';

export const CLAVE_SUBSANACION = '0192f0c0-0000-7000-8000-00000000dd01';
export const DUENO = Buffer.alloc(32, 7);
export const DOC_PRESENTADO = '0192f0c0-0000-7000-8000-00000000d001';
export const DOC_VOUCHER = '0192f0c0-0000-7000-8000-00000000d002';

export const observacionVigente = (numero = 1) =>
  Observacion.crear({
    id: '0192f0c0-0000-7000-8000-00000000ab01',
    expedienteId: EXPEDIENTE,
    expedienteCodigo: 'EXP-2026-000001',
    numero,
    motivo: 'Falta el DNI.',
    areaId: AREA,
    areaNombre: 'Secretaría Académica',
    responsableId: USUARIO.id,
    responsableRol: 'USUARIO_AREA',
    envioId: null,
    claveIdempotencia: '0192f0c0-0000-7000-8000-0000000cc001',
    registradaEn: new Date('2026-12-10T15:00:00.000Z'),
  });

export interface OpcionesSubsanar {
  archivado?: boolean;
  sinObservacion?: boolean;
  /** Índice (desde 0) del archivo cuyo contenido se rechaza al validar. */
  rechazaElArchivo?: number;
  /** Índice (desde 0) del archivo cuya confirmación falla dentro de la transacción. */
  fallaAlConfirmar?: number;
  fallaElHistorial?: boolean;
  expedienteInexistente?: boolean;
}

let contador = 0;
const uuid = () => `0192f0c0-0000-7000-8000-${String(++contador).padStart(12, '0')}`;

export function armarSubsanar(opciones: OpcionesSubsanar = {}) {
  const pasos: string[] = [];
  const subsanaciones: Subsanacion[] = [];
  const documentos: DocumentoSubsanacion[] = [];
  const eventos: Array<{ evento: EventoObservacion; actor: unknown }> = [];
  const temporales: string[] = [];
  const enlaces = new Set<string>();
  const descartados: string[] = [];
  const temporalesDescartados: string[] = [];
  let confirmaciones = 0;

  const uow = {
    ejecutar: async <T>(fn: () => Promise<T>): Promise<T> => {
      pasos.push('uow');
      const antes = [subsanaciones.length, documentos.length, eventos.length];
      try {
        return await fn();
      } catch (error) {
        subsanaciones.length = antes[0]!;
        documentos.length = antes[1]!;
        eventos.length = antes[2]!;
        throw error;
      }
    },
    despuesDeConfirmar: (a: () => Promise<void>) => void a(),
  };

  const compuerta = {
    bloquear: async () => {
      pasos.push('bloquear');
      return { archivado: opciones.archivado ?? false };
    },
  };
  const expedientes: ConsultaExpedientes = {
    obtener: async (id) =>
      opciones.expedienteInexistente ? null : { id, codigo: 'EXP-2026-000001', tieneCorreo: false },
    documentosPresentados: async () => [
      {
        id: DOC_PRESENTADO,
        clase: 'SOLICITUD',
        nombreOriginal: 'solicitud.pdf',
        incorporadoEn: new Date('2026-12-02T15:00:00.000Z'),
      },
      {
        id: DOC_VOUCHER,
        clase: 'VOUCHER',
        nombreOriginal: 'voucher.pdf',
        incorporadoEn: new Date('2026-12-02T15:00:00.000Z'),
      },
    ],
    identidadParaHistorial: async () => (opciones.expedienteInexistente ? null : 'DNI 12345678'),
  };
  const repositorio = {
    vigenteDe: async () => {
      const cerrada = subsanaciones.some((s) => s.observacionId === observacionVigente().id);
      return opciones.sinObservacion || cerrada ? null : observacionVigente();
    },
    buscarSubsanacionPorClave: async (_e: string, clave: string) =>
      subsanaciones.find((s) => s.claveIdempotencia === clave) ?? null,
    insertarSubsanacion: async (s: Subsanacion) => {
      pasos.push('guardar-subsanacion');
      if (subsanaciones.some((x) => x.observacionId === s.observacionId)) {
        throw new ObservacionYaVigenteError();
      }
      subsanaciones.push(s);
    },
    insertarDocumento: async (d: DocumentoSubsanacion) => {
      pasos.push('guardar-documento');
      documentos.push(d);
    },
    documentosDeExpediente: async () => [...documentos],
    documentosDeSubsanacion: async (id: string) => documentos.filter((d) => d.subsanacionId === id),
  };
  const archivos = {
    subirTemporal: async (a: { id: string; nombreOriginal: string }) => {
      pasos.push(`validar:${a.nombreOriginal}`);
      if (
        opciones.rechazaElArchivo !== undefined &&
        temporales.length === opciones.rechazaElArchivo
      ) {
        throw new ArchivoRechazadoError('PDF_ILEGIBLE', 'El PDF está dañado.');
      }
      temporales.push(a.id);
      return { id: a.id };
    },
    confirmar: async (temporalId: string) => {
      pasos.push('confirmar');
      if (opciones.fallaAlConfirmar === confirmaciones) {
        throw new Error('el disco no responde');
      }
      confirmaciones += 1;
      const id = uuid();
      const ruta = `documentos/2026/12/${id}`;
      enlaces.add(ruta);
      return {
        ruta,
        sha256: Buffer.alloc(32, confirmaciones),
        nombreOriginal: `${temporalId}.pdf`,
        tipoMime: 'application/pdf',
        tamanoBytes: 100 * confirmaciones,
      };
    },
    descartar: async (ruta: string) => {
      descartados.push(ruta);
      enlaces.delete(ruta);
    },
    descartarTemporal: async (id: string) => {
      temporalesDescartados.push(id);
    },
    leerVerificado: async () => Buffer.from('contenido'),
  };
  const historial = {
    registrar: async (evento: EventoObservacion, actor?: unknown) => {
      pasos.push(`evento:${evento.accion}`);
      if (opciones.fallaElHistorial) throw new Error('el historial no responde');
      eventos.push({ evento, actor });
    },
  };
  return {
    pasos,
    subsanaciones,
    documentos,
    eventos,
    enlaces,
    descartados,
    temporalesDescartados,
    deps: { compuerta, expedientes, repositorio, archivos, historial, uow, reloj, maxArchivos: 3 },
  };
}

export const archivo = (n: number) => ({
  id: `0192f0c0-0000-7000-8000-0000000fa${String(n).padStart(3, '0')}`,
  nombreOriginal: `subsanacion-${n}.pdf`,
  sha256: String(n).repeat(64).slice(0, 64),
});
