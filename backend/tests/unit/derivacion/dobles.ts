// Puertos en memoria de Derivación para las pruebas unitarias (no es una prueba: Jest solo ejecuta
// los *.test.ts). La transacción real y la concurrencia se prueban contra Postgres.
import type { ArchivosDerivacion } from '../../../src/modules/derivacion/domain/archivos.port.js';
import type { ConsultaAreas } from '../../../src/modules/derivacion/domain/consulta-areas.port.js';
import type { ConsultaExpedientes } from '../../../src/modules/derivacion/domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../../../src/modules/derivacion/domain/consulta-personal.port.js';
import type { Derivacion } from '../../../src/modules/derivacion/domain/derivacion.js';
import type {
  DocumentoDerivacion,
  Operacion,
  RepositorioDerivaciones,
} from '../../../src/modules/derivacion/domain/derivacion.repository.js';
import type { EventoDerivacion } from '../../../src/modules/derivacion/domain/registro-historial.port.js';
import type { ResumenExpediente } from '../../../src/modules/derivacion/domain/resumen-expediente.js';

export const EXPEDIENTE = '0192f0c0-0000-7000-8000-000000000001';
export const MESA = '0192f0c0-0000-7000-8000-0000000000c1';
export const SECRETARIA = '0192f0c0-0000-7000-8000-0000000000c2';
export const UNIDAD = '0192f0c0-0000-7000-8000-0000000000c3';
export const INACTIVA = '0192f0c0-0000-7000-8000-0000000000c4';
export const TEMPORAL = '0192f0c0-0000-7000-8000-0000000000f1';

export const OPERADOR = {
  id: '0192f0c0-0000-7000-8000-0000000000a1',
  nombreUsuario: 'operador.uno',
  rol: 'OPERADOR_MESA_PARTES',
  areaId: MESA,
};

export const reloj = { ahora: () => new Date('2026-03-02T15:00:00.000Z') };

const AREAS = new Map([
  [MESA, { id: MESA, nombre: 'Mesa de Partes', activa: true }],
  [SECRETARIA, { id: SECRETARIA, nombre: 'Secretaría Académica', activa: true }],
  [UNIDAD, { id: UNIDAD, nombre: 'Unidad Administrativa', activa: true }],
  [INACTIVA, { id: INACTIVA, nombre: 'Área cerrada', activa: false }],
]);

export function armarPuertos(resumen: Partial<ResumenExpediente> = {}) {
  const pasos: string[] = [];
  const eventos: EventoDerivacion[] = [];
  const operaciones: Operacion[] = [];
  const derivaciones: Derivacion[] = [];
  const documentos: DocumentoDerivacion[] = [];
  const estado: ResumenExpediente = {
    id: EXPEDIENTE,
    codigo: 'EXP-2026-000001',
    canal: 'VIRTUAL',
    areaDestinoId: SECRETARIA,
    claseDocumento: null,
    revisadoEn: null,
    derivadoEn: null,
    ...resumen,
  };

  const repositorio: RepositorioDerivaciones = {
    bloquearExpediente: async () => void pasos.push('bloquear'),
    buscarOperacion: async (usuarioId, clave) => {
      const o = operaciones.find((x) => x.usuarioId === usuarioId && x.claveIdempotencia === clave);
      if (!o) return null;
      return {
        operacion: o,
        derivaciones: derivaciones.filter((d) => d.operacionId === o.id),
        documento: documentos.find((d) => d.operacionId === o.id) ?? null,
      };
    },
    deExpediente: async (id) => derivaciones.filter((d) => d.expedienteId === id),
    crearOperacion: async (o) => void operaciones.push(o),
    insertar: async (d) => {
      pasos.push('insertar');
      derivaciones.push(d);
    },
    insertarDocumento: async (d) => void documentos.push(d),
  };

  const expedientes: ConsultaExpedientes = {
    obtener: async (id) => (id === estado.id ? { ...estado } : null),
    marcarRevisadoSiFalta: async () => {
      pasos.push('marcarRevisadoSiFalta');
      if (estado.canal !== 'VIRTUAL' || estado.revisadoEn) return false;
      estado.revisadoEn = reloj.ahora();
      return true;
    },
    marcarDerivado: async (_id, _usuarioId, en) => {
      pasos.push('marcarDerivado');
      estado.derivadoEn = en;
    },
  };

  const areas: ConsultaAreas = {
    obtener: async (id) => AREAS.get(id) ?? null,
    listarActivas: async () =>
      [...AREAS.values()].filter((a) => a.activa).map(({ id, nombre }) => ({ id, nombre })),
    bloquearActivas: async (ids) => {
      pasos.push('bloquearAreas');
      return ids.flatMap((id) => AREAS.get(id) ?? []);
    },
  };

  const personal: ConsultaPersonal = {
    activosPorArea: async () => new Map([[SECRETARIA, 2]]),
    nombresDeUsuario: async (ids) =>
      new Map(ids.map((id) => [id, id === OPERADOR.id ? OPERADOR.nombreUsuario : 'otro'])),
  };

  const archivos: ArchivosDerivacion = {
    subirTemporal: async () => {
      throw new Error('no se usa');
    },
    confirmar: async (temporalId, usuarioId) => {
      pasos.push(`confirmar:${temporalId}:${usuarioId}`);
      return {
        ruta: 'documentos/2026/03/doc-1',
        sha256: Buffer.alloc(32, 7),
        nombreOriginal: 'proveido.pdf',
        tipoMime: 'application/pdf',
        tamanoBytes: 100,
      };
    },
    descartar: async (ruta) => void pasos.push(`descartar:${ruta}`),
  };

  const historial = { registrar: async (e: EventoDerivacion) => void eventos.push(e) };

  return {
    estado,
    pasos,
    eventos,
    operaciones,
    derivaciones,
    documentos,
    repositorio,
    expedientes,
    areas,
    personal,
    archivos,
    historial,
  };
}

export const uow = {
  ejecutar: <T>(fn: () => Promise<T>) => fn(),
  despuesDeConfirmar: (a: () => Promise<void>) => void a(),
};
