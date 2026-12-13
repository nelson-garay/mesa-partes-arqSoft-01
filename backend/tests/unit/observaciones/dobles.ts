// Dobles de los puertos de Observaciones para las pruebas unitarias (T008). Anotan los pasos en el
// orden en que ocurren, para comprobar el de RegistrarObservacionUseCase (ADR-027, ADR-029).
import type { EstadoParaActuar } from '../../../src/modules/observaciones/domain/compuerta-expediente.port.js';
import type { Observacion } from '../../../src/modules/observaciones/domain/observacion.js';
import type { EventoObservacion } from '../../../src/modules/observaciones/domain/registro-historial.port.js';
import { ObservacionYaVigenteError } from '../../../src/shared/errores.js';

export const EXPEDIENTE = '0192f0c0-0000-7000-8000-00000000e001';
export const OTRO_EXPEDIENTE = '0192f0c0-0000-7000-8000-00000000e002';
export const AREA = '0192f0c0-0000-7000-8000-00000000a001';
export const USUARIO = {
  id: '0192f0c0-0000-7000-8000-00000000b001',
  nombreUsuario: 'secretaria.uno',
  rol: 'USUARIO_AREA',
  areaId: AREA,
  areaNombre: 'Secretaría Académica',
};
export const CLAVE = '0192f0c0-0000-7000-8000-00000000cc01';
export const MOTIVO = 'Falta la copia legible de su DNI.';

export const reloj = { ahora: () => new Date('2026-12-14T15:00:00.000Z') };

export const uow = {
  ejecutar: <T>(fn: () => Promise<T>) => fn(),
  despuesDeConfirmar: (a: () => Promise<void>) => void a(),
};

export const ESTADO_OK: EstadoParaActuar = {
  atencionVigente: true,
  pendienteDeRecepcion: false,
  soloConocimiento: false,
  archivado: false,
};

export interface OpcionesDobles {
  estado?: Partial<EstadoParaActuar>;
  expediente?: { tieneCorreo: boolean } | null;
  /** Observaciones ya guardadas; las de `subsanadas` (por id) tienen su subsanación. */
  previas?: Observacion[];
  subsanadas?: string[];
  fallaElEvento?: boolean;
  fallaElAviso?: boolean;
  /** El repositorio rechaza la inserción como lo haría el disparador (defensa en profundidad). */
  fallaLaInsercion?: boolean;
}

export function armarPuertos(opciones: OpcionesDobles = {}) {
  const pasos: string[] = [];
  const eventos: EventoObservacion[] = [];
  const observaciones: Observacion[] = [...(opciones.previas ?? [])];
  const subsanadas = new Set(opciones.subsanadas ?? []);
  const avisos: Array<{ expedienteId: string; envioId: string }> = [];

  const compuerta = {
    adquirir: async () => {
      pasos.push('compuerta');
      return { ...ESTADO_OK, ...opciones.estado };
    },
    consultar: async () => ({ ...ESTADO_OK, ...opciones.estado }),
  };
  const expedientes = {
    obtener: async (id: string) => {
      if (opciones.expediente === null) return null;
      return {
        id,
        codigo: 'EXP-2026-000001',
        tieneCorreo: opciones.expediente?.tieneCorreo ?? true,
      };
    },
    documentosPresentados: async () => [],
    identidadParaHistorial: async () => 'DNI 12345678',
  };
  const vigentes = (expedienteId: string) =>
    observaciones
      .filter((o) => o.expedienteId === expedienteId && !subsanadas.has(o.id))
      .sort((a, b) => b.numero - a.numero);
  const repositorio = {
    buscarPorClave: async (responsableId: string, clave: string) =>
      observaciones.find(
        (o) => o.responsableId === responsableId && o.claveIdempotencia === clave,
      ) ?? null,
    vigenteDe: async (expedienteId: string) => vigentes(expedienteId)[0] ?? null,
    siguienteNumero: async (expedienteId: string) =>
      Math.max(
        0,
        ...observaciones.filter((o) => o.expedienteId === expedienteId).map((o) => o.numero),
      ) + 1,
    insertar: async (o: Observacion) => {
      pasos.push('guardar');
      if (opciones.fallaLaInsercion) throw new ObservacionYaVigenteError();
      observaciones.push(o);
    },
    deExpediente: async (expedienteId: string) =>
      observaciones
        .filter((o) => o.expedienteId === expedienteId)
        .sort((a, b) => b.numero - a.numero)
        .map((o) => ({
          observacion: o,
          subsanacion: subsanadas.has(o.id)
            ? {
                id: '0192f0c0-0000-7000-8000-0000000005a1',
                recibidaEn: new Date('2026-12-14T16:00:00.000Z'),
                documentos: [],
              }
            : null,
        })),
  };
  const historial = {
    registrar: async (e: EventoObservacion) => {
      pasos.push(`evento:${e.accion}`);
      if (opciones.fallaElEvento && e.accion === 'OBSERVACION_REGISTRADA') {
        throw new Error('el historial no responde');
      }
      eventos.push(e);
    },
  };
  const notificador = {
    programarAviso: async (a: { expedienteId: string }, o: { envioId: string }) => {
      pasos.push('aviso');
      if (opciones.fallaElAviso) throw new Error('la cola no responde');
      avisos.push({ expedienteId: a.expedienteId, envioId: o.envioId });
    },
    estadosDe: async () => new Map(),
  };
  return {
    pasos,
    eventos,
    observaciones,
    avisos,
    puertos: { compuerta, expedientes, repositorio, historial, notificador },
  };
}
