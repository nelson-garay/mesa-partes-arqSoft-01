// Dobles de los puertos de Respuestas para las pruebas unitarias (T014). Anotan los pasos en el
// orden en que ocurren, para comprobar el de RegistrarRespuestaUseCase (research D11).
import type { Respuesta } from '../../../src/modules/respuestas/domain/respuesta.js';
import type { DocumentoRespuesta } from '../../../src/modules/respuestas/domain/documento-respuesta.js';
import type { EstadoParaActuar } from '../../../src/modules/respuestas/domain/compuerta-expediente.port.js';
import type { EventoRespuesta } from '../../../src/modules/respuestas/domain/registro-historial.port.js';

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
export const TEMPORAL = '0192f0c0-0000-7000-8000-0000000a0001';
export const RUTA = 'documentos/2026/03/0192f0c0-0000-7000-8000-0000000d0001';

export const reloj = { ahora: () => new Date('2026-03-02T15:00:00.000Z') };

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
  expediente?: { tieneCorreo: boolean; correo?: string } | null;
  fallaElEvento?: boolean;
  fallaElAviso?: boolean;
}

export function armarPuertos(opciones: OpcionesDobles = {}) {
  const pasos: string[] = [];
  const eventos: EventoRespuesta[] = [];
  const respuestas: Respuesta[] = [];
  const documentos: DocumentoRespuesta[] = [];
  const avisos: Array<{ expedienteId: string; envioId: string }> = [];
  const confirmados: string[] = [];
  const descartados: string[] = [];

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
        ...(opciones.expediente?.correo ? { correo: opciones.expediente.correo } : {}),
        conCosto: false,
        sinVoucher: false,
      };
    },
  };
  const repositorio = {
    buscarPorClave: async (responsableId: string, clave: string) => {
      const r = respuestas.find(
        (x) => x.responsableId === responsableId && x.claveIdempotencia === clave,
      );
      return r
        ? { respuesta: r, documentos: documentos.filter((d) => d.respuestaId === r.id) }
        : null;
    },
    buscar: async (id: string) => {
      const r = respuestas.find((x) => x.id === id);
      return r ?? null;
    },
    insertar: async (r: Respuesta) => {
      pasos.push('guardar');
      respuestas.push(r);
    },
    insertarDocumento: async (d: DocumentoRespuesta) => {
      pasos.push('guardar-documento');
      documentos.push(d);
    },
  };
  const archivos = {
    confirmar: async (temporalId: string) => {
      pasos.push('documentos');
      confirmados.push(temporalId);
      return {
        ruta: RUTA,
        sha256: Buffer.alloc(32, 1),
        nombreOriginal: 'resolucion.pdf',
        tipoMime: 'application/pdf',
        tamanoBytes: 100,
      };
    },
    descartar: async (ruta: string) => {
      descartados.push(ruta);
    },
  };
  const historial = {
    registrar: async (e: EventoRespuesta) => {
      pasos.push(`evento:${e.accion}`);
      if (opciones.fallaElEvento && e.accion === 'RESPUESTA_REGISTRADA') {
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
    respuestas,
    documentos,
    avisos,
    confirmados,
    descartados,
    puertos: { compuerta, expedientes, repositorio, archivos, historial, notificador },
  };
}
