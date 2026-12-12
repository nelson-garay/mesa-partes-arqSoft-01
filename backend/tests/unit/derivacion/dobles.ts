// Puertos en memoria de Derivación para las pruebas unitarias (no es una prueba: Jest solo ejecuta
// los *.test.ts). La transacción real y la concurrencia se prueban contra Postgres.
import {
  calcularAcceso,
  type ConsultaAcceso,
} from '../../../src/modules/derivacion/domain/acceso.js';
import type { ArchivoExpediente } from '../../../src/modules/derivacion/domain/archivo-expediente.js';
import { SituacionExpediente } from '../../../src/modules/derivacion/domain/situacion-expediente.js';
import type { ArchivosDerivacion } from '../../../src/modules/derivacion/domain/archivos.port.js';
import type { ConsultaAreas } from '../../../src/modules/derivacion/domain/consulta-areas.port.js';
import type {
  ConsultaExpedientes,
  ExpedienteParaArea,
} from '../../../src/modules/derivacion/domain/consulta-expedientes.port.js';
import type { ConsultaPersonal } from '../../../src/modules/derivacion/domain/consulta-personal.port.js';
import {
  Derivacion,
  pendienteEnBandeja,
  type DatosDerivacion,
} from '../../../src/modules/derivacion/domain/derivacion.js';
import type {
  DocumentoDerivacion,
  FiltrosBandejaArea,
  FiltrosEnviados,
  Operacion,
  RepositorioDerivaciones,
} from '../../../src/modules/derivacion/domain/derivacion.repository.js';
import {
  esVigente,
  type EstadoDerivacion,
} from '../../../src/modules/derivacion/domain/estado-derivacion.js';
import type { EventoDerivacion } from '../../../src/modules/derivacion/domain/registro-historial.port.js';
import type { ResumenExpediente } from '../../../src/modules/derivacion/domain/resumen-expediente.js';

export const EXPEDIENTE = '0192f0c0-0000-7000-8000-000000000001';
export const MESA = '0192f0c0-0000-7000-8000-0000000000c1';
export const SECRETARIA = '0192f0c0-0000-7000-8000-0000000000c2';
export const UNIDAD = '0192f0c0-0000-7000-8000-0000000000c3';
export const INACTIVA = '0192f0c0-0000-7000-8000-0000000000c4';
export const DIRECCION = '0192f0c0-0000-7000-8000-0000000000c5';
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
  [DIRECCION, { id: DIRECCION, nombre: 'Dirección General', activa: true }],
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

  /** Filtros que recibió la bandeja, para comprobar lo que pasa el caso de uso. */
  const filtrosBandeja: FiltrosBandejaArea[] = [];
  const filtrosEnviados: FiltrosEnviados[] = [];
  /** Si se llena, `cambiarEstado` responde que otra persona ganó (research D2). */
  const competidor: { estado: EstadoDerivacion | null } = { estado: null };

  /** 005: el acto de archivo del expediente (null: no está archivado). */
  const archivado: { archivo: ArchivoExpediente | null } = { archivo: null };

  const repositorio: RepositorioDerivaciones = {
    bloquearExpediente: async () => void pasos.push('bloquear'),
    buscar: async (id) => derivaciones.find((d) => d.id === id) ?? null,
    cambiarEstado: async (nueva, desde) => {
      pasos.push(`cambiarEstado:${desde}->${nueva.estado}`);
      const i = derivaciones.findIndex((d) => d.id === nueva.id);
      if (i < 0 || derivaciones[i]!.estado !== desde) return false;
      if (competidor.estado) {
        derivaciones[i] = Derivacion.desde({ ...derivaciones[i]!, estado: competidor.estado });
        return false;
      }
      derivaciones[i] = nueva;
      return true;
    },
    bandeja: async (f) => {
      filtrosBandeja.push(f);
      const elementos = derivaciones
        .filter((d) => d.areaDestinoId === f.areaId)
        .filter((d) =>
          f.vista === 'PENDIENTES'
            ? pendienteEnBandeja(d, f.conocimientoConfirma, f.incluirDevolucionesRecibidas)
            : true,
        )
        .sort((a, b) => a.creadaEn.getTime() - b.creadaEn.getTime());
      return { elementos, total: elementos.length };
    },
    vigentesDeArea: async (expedienteId, areaId) =>
      derivaciones.filter(
        (d) => d.expedienteId === expedienteId && d.areaDestinoId === areaId && esVigente(d.estado),
      ),
    enviados: async (f) => {
      filtrosEnviados.push(f);
      const elementos = derivaciones
        .filter((d) => d.areaOrigenId === f.areaId)
        .filter((d) => (f.estado ? d.estado === f.estado : true))
        .sort((a, b) => b.creadaEn.getTime() - a.creadaEn.getTime())
        .map((derivacion) => ({
          derivacion,
          motivoDevolucion:
            derivacion.estado === 'DEVUELTA'
              ? (derivaciones.find((x) => x.id === derivacion.cerradaPorDerivacionId)
                  ?.indicaciones ?? null)
              : null,
        }));
      return { elementos, total: elementos.length };
    },
    recorridoDe: async (expedienteId) =>
      derivaciones
        .filter((d) => d.expedienteId === expedienteId)
        .sort((a, b) => a.creadaEn.getTime() - b.creadaEn.getTime()),
    deOperacion: async (operacionId) => derivaciones.filter((d) => d.operacionId === operacionId),
    documentoDeOperacion: async (operacionId) =>
      documentos.find((d) => d.operacionId === operacionId) ?? null,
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
    situacionDe: async (id) =>
      new SituacionExpediente(
        derivaciones.filter((d) => d.expedienteId === id),
        archivado.archivo?.expedienteId === id,
      ),
    estaArchivado: async (id) => archivado.archivo?.expedienteId === id,
    archivoDe: async (id) => (archivado.archivo?.expedienteId === id ? archivado.archivo : null),
    insertarArchivo: async (a) => {
      pasos.push('insertarArchivo');
      archivado.archivo = a;
    },
    marcarDerivacionesArchivadas: async (id) => {
      pasos.push('marcarDerivacionesArchivadas');
      return derivaciones.filter((d) => d.expedienteId === id).length;
    },
    archivados: async () => ({ elementos: [], total: 0 }),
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
    marcarArchivado: async () => void pasos.push('marcarArchivado'),
    resumenesPorIds: async (ids) => {
      pasos.push(`resumenesPorIds:${ids.length}`);
      return new Map(
        ids
          .filter((id) => id === estado.id)
          .map((id) => [
            id,
            {
              administrado: 'Ana Quispe',
              tipoTramite: 'Constancia de estudios',
              claseDocumento: null,
            },
          ]),
      );
    },
    detalleParaArea: async (id, contexto) => {
      if (id !== estado.id) return null;
      consultas.push(contexto);
      return detalleDelExpediente();
    },
    documento: async (expedienteId, documentoId) =>
      expedienteId === estado.id
        ? (detalleDelExpediente().documentos.find((d) => d.id === documentoId) ?? null)
        : null,
    descargarDocumento: async (e) => {
      descargas.push(e);
      return {
        contenido: Buffer.from('%PDF'),
        nombre: 'solicitud.pdf',
        tipoMime: 'application/pdf',
        sha256: Buffer.alloc(32, 1),
      };
    },
  };

  /** Lo que el caso de uso le pidió a Recepción (que registra la consulta y la descarga). */
  const consultas: Array<{ derivacionIds: string[] }> = [];
  const descargas: Array<{ expedienteId: string; documentoId: string; derivacionIds: string[] }> =
    [];

  /** ADR-015 en memoria: la misma regla de `calcularAcceso` sobre las derivaciones guardadas. */
  const finalidadesVigentes = (expedienteId: string, areaId: string) =>
    derivaciones
      .filter(
        (d) => d.expedienteId === expedienteId && d.areaDestinoId === areaId && esVigente(d.estado),
      )
      .map((d) => d.finalidad);
  const acceso: ConsultaAcceso = {
    tieneDerivacionVigente: async (e, a) => finalidadesVigentes(e, a).length > 0,
    accesoDeArea: async (e, a) => ({
      ...calcularAcceso(finalidadesVigentes(e, a)),
      ...(archivado.archivo?.expedienteId === e ? { archivado: true as const } : {}),
    }),
    contarPendientesDeAccion: async () => 0,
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
    leerVerificado: async (ruta) => {
      pasos.push(`leer:${ruta}`);
      return Buffer.from('%PDF-proveido');
    },
  };

  const historial = { registrar: async (e: EventoDerivacion) => void eventos.push(e) };

  return {
    estado,
    pasos,
    eventos,
    operaciones,
    derivaciones,
    documentos,
    filtrosBandeja,
    filtrosEnviados,
    competidor,
    archivado,
    consultas,
    descargas,
    repositorio,
    expedientes,
    areas,
    personal,
    archivos,
    historial,
    acceso,
  };
}

export const DOC_SOLICITUD = '0192f0c0-0000-7000-8000-0000000000d1';
export const DOC_VOUCHER = '0192f0c0-0000-7000-8000-0000000000d2';

/** Un ingreso virtual con su solicitud y su voucher (lo que entrega Recepción, sin la clave). */
export function detalleDelExpediente(): ExpedienteParaArea {
  const documento = (id: string, clase: string, nombre: string) => ({
    id,
    clase,
    nombreOriginal: nombre,
    tipoMime: 'application/pdf',
    tamanoBytes: 10,
    sha256: Buffer.alloc(32, 3),
    incorporadoEn: new Date('2026-03-02T14:00:00Z'),
  });
  return {
    id: EXPEDIENTE,
    codigo: 'EXP-2026-000001',
    canal: 'VIRTUAL',
    recibidoEn: new Date('2026-03-02T14:00:00Z'),
    fechaPresentacion: '2026-03-02',
    condiciones: {
      condicionId: '0192f0c0-0000-7000-8000-0000000000e9',
      numeroVersion: 1,
      nombreTipo: 'Constancia de estudios',
      requisitos: ['Solicitud'],
      costo: '10.00',
      plazoDiasHabiles: 5,
    },
    claseDocumento: null,
    asunto: null,
    sinVoucher: false,
    administrado: {
      tipoDocumento: 'DNI',
      numeroDocumento: '12345678',
      nombres: 'Ana',
      apellidos: 'Quispe',
    },
    documentos: [
      documento(DOC_SOLICITUD, 'SOLICITUD', 'solicitud.pdf'),
      documento(DOC_VOUCHER, 'VOUCHER', 'voucher.pdf'),
    ],
  };
}

/** Una derivación ya registrada en los dobles, hacia `destino` desde Mesa de Partes. */
export function derivacionRegistrada(extra: Partial<DatosDerivacion> & { id: string }): Derivacion {
  return Derivacion.desde({
    operacionId: '0192f0c0-0000-7000-8000-0000000000b0',
    expedienteId: EXPEDIENTE,
    expedienteCodigo: 'EXP-2026-000001',
    areaOrigenId: MESA,
    areaDestinoId: SECRETARIA,
    areaSugeridaId: null,
    responsableId: OPERADOR.id,
    responsableRol: OPERADOR.rol,
    creadaEn: new Date('2026-03-02T15:00:00Z'),
    indicaciones: 'Atender.',
    finalidad: 'ATENCION',
    esDevolucion: false,
    devuelveId: null,
    derivaDesdeId: null,
    estado: 'PENDIENTE_RECEPCION',
    recibidaEn: null,
    recibidaPor: null,
    cerradaEn: null,
    cerradaPor: null,
    cerradaPorDerivacionId: null,
    ...extra,
  });
}

/** Personal de Secretaría Académica y de Unidad Administrativa. */
export const SECRETARIO = {
  id: '0192f0c0-0000-7000-8000-0000000000a3',
  nombreUsuario: 'secretaria.uno',
  rol: 'USUARIO_AREA',
  areaId: SECRETARIA,
};
/** Dirección General: su área es una de prueba distinta de las demás (no hay un área propia). */
export const DIRECTOR = {
  id: '0192f0c0-0000-7000-8000-0000000000a5',
  nombreUsuario: 'director.uno',
  rol: 'DIRECCION_GENERAL',
  areaId: DIRECCION,
};
export const ADMINISTRATIVO = {
  id: '0192f0c0-0000-7000-8000-0000000000a4',
  nombreUsuario: 'administrativo.uno',
  rol: 'USUARIO_AREA',
  areaId: UNIDAD,
};

export const uow = {
  ejecutar: <T>(fn: () => Promise<T>) => fn(),
  despuesDeConfirmar: (a: () => Promise<void>) => void a(),
};
