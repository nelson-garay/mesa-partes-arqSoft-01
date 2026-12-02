/**
 * Caché del catálogo en Redis (T120; ADR-006, research D7; patrón Decorator).
 * - `CachedCatalogoRepository` envuelve el repositorio de tipos de trámite y guarda la lista de
 *   ofrecibles; `CachedAreasRepository` envuelve el de áreas y guarda las áreas activas.
 *   Ambas claves viven 5 minutos.
 * - Toda escritura borra las claves afectadas DESPUÉS de confirmar la transacción
 *   (`despuesDeConfirmar`): si se revierte, la caché no cambia.
 * - Si Redis falla o tarda, se lee de PostgreSQL y se sigue: la caché nunca es obligatoria.
 * Una lectura que coincida con una escritura puede dejar la lista anterior hasta 5 minutos; es
 * el costo aceptado de una caché sin bloqueos (la verdad siempre está en PostgreSQL).
 */
import type { Logger } from 'pino';
import type { AlmacenCache } from '../../../shared/cache.js';
import type { UnidadDeTrabajo } from '../../../shared/db/unidad-de-trabajo.js';
import { Area, type EstadoArea } from '../domain/area.js';
import type { RepositorioAreas } from '../domain/area.repository.js';
import {
  CondicionesTipoTramite,
  type NuevaVersionCondiciones,
} from '../domain/condiciones-tipo-tramite.js';
import { TipoTramite, type NuevoTipoTramite } from '../domain/tipo-tramite.js';
import type {
  FiltrosTiposTramite,
  RepositorioTiposTramite,
} from '../domain/tipo-tramite.repository.js';

export const CLAVE_OFRECIBLES = 'mesa-partes:catalogo:ofrecibles';
export const CLAVE_AREAS_ACTIVAS = 'mesa-partes:catalogo:areas-activas';
export const TTL_SEGUNDOS = 300;
/** Más que esto y se usa PostgreSQL: una caché lenta no debe frenar la API. */
const ESPERA_MAXIMA_MS = 300;

type RegistroAvisos = Pick<Logger, 'warn'>;

function conLimite<T>(promesa: Promise<T>): Promise<T> {
  let temporizador: NodeJS.Timeout | undefined;
  const limite = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(
      () => rechazar(new Error('Redis no respondió a tiempo')),
      ESPERA_MAXIMA_MS,
    );
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(temporizador));
}

/** Lectura con respaldo y borrado diferido al commit, comunes a ambos decoradores. */
class Cache {
  constructor(
    private readonly almacen: AlmacenCache,
    private readonly uow: UnidadDeTrabajo,
    private readonly logger: RegistroAvisos,
  ) {}

  async leer<T, J>(
    clave: string,
    cargar: () => Promise<T>,
    aJson: (valor: T) => J,
    desdeJson: (json: J) => T,
  ): Promise<T> {
    try {
      const texto = await conLimite(this.almacen.get(clave));
      if (texto !== null) return desdeJson(JSON.parse(texto) as J);
    } catch (error) {
      this.logger.warn({ err: error, clave }, 'Caché no disponible; se lee de PostgreSQL');
    }
    const valor = await cargar();
    try {
      await conLimite(this.almacen.set(clave, JSON.stringify(aJson(valor)), { EX: TTL_SEGUNDOS }));
    } catch (error) {
      this.logger.warn({ err: error, clave }, 'No se pudo guardar en la caché');
    }
    return valor;
  }

  /** Borra las claves cuando la transacción en curso se confirme. */
  invalidar(...claves: string[]): void {
    this.uow.despuesDeConfirmar(async () => {
      try {
        await conLimite(this.almacen.del(claves));
      } catch (error) {
        // Sin Redis no hay nada que borrar; si volvió, la clave vence por su TTL.
        this.logger.warn({ err: error, claves }, 'No se pudo borrar la caché');
      }
    });
  }
}

// --- Serialización --------------------------------------------------------------------------

interface CondicionesJson extends Omit<NuevaVersionCondiciones, 'vigenteDesde'> {
  id: string;
  tipoTramiteId: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
}
interface TipoJson {
  id: string;
  nombre: string;
  estado: TipoTramite['estado'];
  version: number;
  condicion: CondicionesJson;
}
interface AreaJson {
  id: string;
  nombre: string;
  estado: EstadoArea;
  version: number;
}

const tiposAJson = (tipos: TipoTramite[]): TipoJson[] =>
  tipos.map((t) => {
    const c = t.condicionVigente;
    return {
      id: t.id,
      nombre: t.nombre,
      estado: t.estado,
      version: t.version,
      condicion: {
        id: c.id,
        tipoTramiteId: c.tipoTramiteId,
        numeroVersion: c.numeroVersion,
        requisitos: c.requisitos,
        costo: c.costo,
        plazoDiasHabiles: c.plazoDiasHabiles,
        areaDestinoId: c.areaDestinoId,
        areaDestinoNombre: c.areaDestinoNombre,
        vigenteDesde: c.vigenteDesde.toISOString(),
        vigenteHasta: c.vigenteHasta?.toISOString() ?? null,
        registradaPor: c.registradaPor,
      },
    };
  });

const tiposDesdeJson = (json: TipoJson[]): TipoTramite[] =>
  json.map(
    (t) =>
      new TipoTramite(
        t.id,
        t.nombre,
        t.estado,
        t.version,
        new CondicionesTipoTramite({
          ...t.condicion,
          vigenteDesde: new Date(t.condicion.vigenteDesde),
          vigenteHasta: t.condicion.vigenteHasta ? new Date(t.condicion.vigenteHasta) : null,
        }),
      ),
  );

const areasAJson = (areas: Area[]): AreaJson[] =>
  areas.map((a) => ({ id: a.id, nombre: a.nombre, estado: a.estado, version: a.version }));
const areasDesdeJson = (json: AreaJson[]): Area[] =>
  json.map((a) => new Area(a.id, a.nombre, a.estado, a.version));

// --- Decoradores ----------------------------------------------------------------------------

/** Decorator del repositorio de tipos de trámite: cachea los ofrecibles (FR-025). */
export class CachedCatalogoRepository implements RepositorioTiposTramite {
  private readonly cache: Cache;

  constructor(
    private readonly interno: RepositorioTiposTramite,
    almacen: AlmacenCache,
    uow: UnidadDeTrabajo,
    logger: RegistroAvisos,
  ) {
    this.cache = new Cache(almacen, uow, logger);
  }

  ofrecibles(): Promise<TipoTramite[]> {
    return this.cache.leer(
      CLAVE_OFRECIBLES,
      () => this.interno.ofrecibles(),
      tiposAJson,
      tiposDesdeJson,
    );
  }

  async crear(nuevo: NuevoTipoTramite): Promise<TipoTramite> {
    const creado = await this.interno.crear(nuevo);
    this.cache.invalidar(CLAVE_OFRECIBLES);
    return creado;
  }

  async actualizar(tipo: TipoTramite): Promise<TipoTramite> {
    const guardado = await this.interno.actualizar(tipo);
    this.cache.invalidar(CLAVE_OFRECIBLES);
    return guardado;
  }

  async registrarCondiciones(
    tipoId: string,
    cambio: { cerrada: CondicionesTipoTramite; nueva: NuevaVersionCondiciones },
  ): Promise<void> {
    await this.interno.registrarCondiciones(tipoId, cambio);
    this.cache.invalidar(CLAVE_OFRECIBLES);
  }

  obtener(id: string, opciones?: { bloquear?: boolean }) {
    return this.interno.obtener(id, opciones);
  }
  listar(filtros: FiltrosTiposTramite) {
    return this.interno.listar(filtros);
  }
  versiones(id: string) {
    return this.interno.versiones(id);
  }
  condicionesVigentesEn(id: string, fecha: Date) {
    return this.interno.condicionesVigentesEn(id, fecha);
  }
}

/**
 * Decorator del repositorio de áreas: cachea las áreas activas. Registrar o cambiar un área
 * borra también los ofrecibles, que dependen del estado del área destino (FR-025).
 */
export class CachedAreasRepository implements RepositorioAreas {
  private readonly cache: Cache;

  constructor(
    private readonly interno: RepositorioAreas,
    almacen: AlmacenCache,
    uow: UnidadDeTrabajo,
    logger: RegistroAvisos,
  ) {
    this.cache = new Cache(almacen, uow, logger);
  }

  listarActivas(): Promise<Area[]> {
    return this.cache.leer(
      CLAVE_AREAS_ACTIVAS,
      () => this.interno.listarActivas(),
      areasAJson,
      areasDesdeJson,
    );
  }

  listar(estado?: EstadoArea): Promise<Area[]> {
    return estado === 'ACTIVA' ? this.listarActivas() : this.interno.listar(estado);
  }

  async crear(nombre: string): Promise<Area> {
    const area = await this.interno.crear(nombre);
    this.cache.invalidar(CLAVE_AREAS_ACTIVAS, CLAVE_OFRECIBLES);
    return area;
  }

  async actualizar(area: Area): Promise<Area> {
    const guardada = await this.interno.actualizar(area);
    this.cache.invalidar(CLAVE_AREAS_ACTIVAS, CLAVE_OFRECIBLES);
    return guardada;
  }

  obtener(id: string, opciones?: { bloquear?: boolean }) {
    return this.interno.obtener(id, opciones);
  }
  obtenerParaModificar(id: string) {
    return this.interno.obtenerParaModificar(id);
  }
  contarUso(id: string) {
    return this.interno.contarUso(id);
  }
  primeraCreada() {
    return this.interno.primeraCreada();
  }
}
