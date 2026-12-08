// Puertos en memoria del registro de expedientes, compartidos por las pruebas unitarias de las
// historias 2 y 3 (no es una prueba: Jest solo ejecuta los *.test.ts).
import { createHash } from 'node:crypto';
import { RegistrarExpediente } from '../../../src/modules/recepcion/application/registrar-expediente.js';
import type {
  AdjuntoTemporal,
  DuenoAdjunto,
  RepositorioAdjuntos,
} from '../../../src/modules/recepcion/domain/adjunto.repository.js';
import type { CondicionOfrecible } from '../../../src/modules/recepcion/domain/catalogo.port.js';
import type { NuevoExpediente } from '../../../src/modules/recepcion/domain/expediente.js';
import { CalculadoraFechaPresentacion } from '../../../src/modules/recepcion/domain/fecha-presentacion.js';
import type { MensajeNotificacion } from '../../../src/modules/recepcion/domain/notificador.port.js';
import type { EventoRecepcion } from '../../../src/modules/recepcion/domain/registro-historial.port.js';
import { uuidv7 } from '../../../src/shared/uuid.js';

export const sha = (b: Buffer) => createHash('sha256').update(b).digest();

export const reloj = { ahora: () => relojEstado.ahora };
export const relojEstado = { ahora: new Date('2026-03-02T15:00:00.000Z') }; // lunes 10:00 en Lima
export const uow = {
  ejecutar: <T>(fn: () => Promise<T>) => fn(),
  despuesDeConfirmar: (a: () => Promise<void>) => void a(),
};

export class AdjuntosEnMemoria implements RepositorioAdjuntos {
  filas = new Map<string, AdjuntoTemporal & { dueno: DuenoAdjunto }>();
  async crear(n: Parameters<RepositorioAdjuntos['crear']>[0]) {
    const a = {
      id: n.id ?? uuidv7(),
      clase: n.clase,
      nombreOriginal: n.nombreOriginal,
      tipoMime: n.tipoMime,
      tamanoBytes: n.tamanoBytes,
      sha256: n.sha256,
      creadoEn: relojEstado.ahora,
      expiraEn: n.expiraEn,
      usadoEn: null,
      dueno: n.dueno,
    };
    this.filas.set(a.id, a);
    return a;
  }
  async bloquearDeDueno(dueno: DuenoAdjunto, ids: string[]) {
    return [...this.filas.values()].filter(
      (a) =>
        ids.includes(a.id) &&
        a.dueno.tipo === dueno.tipo &&
        (a.dueno.tipo === 'TOKEN'
          ? a.dueno.tokenHash.equals((dueno as { tokenHash: Buffer }).tokenHash)
          : a.dueno.id === (dueno as { id: string }).id),
    );
  }
  async marcarUsados(ids: string[], usadoEn: Date) {
    for (const id of ids) this.filas.get(id)!.usadoEn = usadoEn;
  }
  async vencidos() {
    return [];
  }
  async borrar(id: string) {
    this.filas.delete(id);
  }
}

export class AlmacenEnMemoria {
  temporales = new Map<string, Buffer>();
  enlaces: string[] = [];
  rutaTemporal(id: string) {
    return `temporal/${id}`;
  }
  async leerTemporal(id: string) {
    const b = this.temporales.get(id);
    if (!b) throw new Error('no existe');
    return b;
  }
  async enlazar(_id: string, ruta: string) {
    this.enlaces.push(ruta);
  }
  async quitarEnlace() {}
  async confirmar(id: string) {
    this.temporales.delete(id);
  }
  async borrarTemporal(id: string) {
    this.temporales.delete(id);
  }
  async huellaDe() {
    return Buffer.alloc(32);
  }
  async leerVerificado() {
    return Buffer.alloc(0);
  }
  async *recorrerDocumentos() {}
}

export interface ExpedienteGuardado {
  nuevo: NuevoExpediente;
  administrado: unknown;
  documentos: unknown[];
}

export function armarRegistro() {
  const adjuntos = new AdjuntosEnMemoria();
  const almacen = new AlmacenEnMemoria();
  const correos: MensajeNotificacion[] = [];
  const eventos: EventoRecepcion[] = [];
  const catalogo = new Map<string, CondicionOfrecible>();
  const guardados: ExpedienteGuardado[] = [];
  let correlativo = 0;
  const registrar = new RegistrarExpediente({
    expedientes: {
      buscarPorIdempotencia: async (clave) => {
        const g = guardados.find((x) => x.nuevo.claveIdempotencia === clave);
        return g
          ? {
              id: g.nuevo.id,
              codigo: g.nuevo.codigo,
              correlativo: g.nuevo.correlativo,
              canal: g.nuevo.canal,
              recibidoEn: g.nuevo.recibidoEn,
              fechaPresentacion: g.nuevo.fechaPresentacion,
              registradoPor: g.nuevo.registradoPor,
            }
          : null;
      },
      siguienteCorrelativo: async () => ++correlativo,
      insertar: async (nuevo, administrado, documentos) => {
        guardados.push({ nuevo, administrado, documentos });
      },
      obtenerResumen: async () => null,
      obtenerCompleto: async () => null,
    },
    adjuntos,
    almacen,
    catalogo: { condicionOfrecible: async (id) => catalogo.get(id) ?? null },
    notificador: {
      programar: async (m) => {
        correos.push(m);
        return { envioId: uuidv7() };
      },
    },
    historial: { registrar: async (e) => void eventos.push(e) },
    hashClave: { calcular: async () => '$argon2id$prueba', verificar: async () => true },
    generadorCargo: { generar: async () => Buffer.from('%PDF-prueba') },
    calculadora: new CalculadoraFechaPresentacion('MISMA_FECHA', {
      horario: { dias: [1, 2, 3, 4, 5], inicio: '08:00', fin: '16:00' },
      esNoHabil: () => false,
    }),
    mensajeCargo: () => ({ asunto: 'Cargo de recepción', texto: 't', html: 'h' }),
    reloj,
    uow,
    logger: { error: () => undefined, warn: () => undefined },
    config: {
      codigoFormato: 'EXP-{AAAA}-{NNNNNN}',
      envioMaximoBytes: 30 * 1024 * 1024,
      institucion: 'IES de prueba',
    },
  });
  return { adjuntos, almacen, correos, eventos, catalogo, guardados, registrar };
}

export function condicionDePrueba(costo = '0.00'): CondicionOfrecible {
  const tipoTramiteId = uuidv7();
  return {
    id: uuidv7(),
    tipoTramiteId,
    nombreTipo: 'Constancia',
    numeroVersion: 1,
    requisitos: ['Solicitud'],
    costo,
    plazoDiasHabiles: 5,
    areaDestinoId: uuidv7(),
  };
}
