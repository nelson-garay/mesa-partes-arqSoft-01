/** Puerto RepositorioTiposTramite (T118): tipos de trámite y versiones de sus condiciones. */
import type {
  CondicionesTipoTramite,
  NuevaVersionCondiciones,
} from './condiciones-tipo-tramite.js';
import type { EstadoTipoTramite, NuevoTipoTramite, TipoTramite } from './tipo-tramite.js';

export interface FiltrosTiposTramite {
  estado?: EstadoTipoTramite;
  /** Solo los tipos cuya condición VIGENTE tiene esta área como destino (FR-020). */
  areaDestinoId?: string;
}

export interface RepositorioTiposTramite {
  /** Crea el tipo activo con su versión 1. Rechaza un nombre repetido (NOMBRE_DUPLICADO). */
  crear(nuevo: NuevoTipoTramite): Promise<TipoTramite>;
  /** El tipo con su condición vigente. Con `bloquear`, FOR UPDATE dentro de la transacción. */
  obtener(id: string, opciones?: { bloquear?: boolean }): Promise<TipoTramite | null>;
  listar(filtros: FiltrosTiposTramite): Promise<TipoTramite[]>;
  /** Todas las versiones, de la más reciente a la más antigua (FR-023). */
  versiones(id: string): Promise<CondicionesTipoTramite[]>;
  /** La versión vigente en esa fecha, o null (SC-008). */
  condicionesVigentesEn(id: string, fecha: Date): Promise<CondicionesTipoTramite | null>;
  /** Activos cuya área destino vigente está activa (FR-025). */
  ofrecibles(): Promise<TipoTramite[]>;
  /** Guarda nombre y estado si `version` no cambió (ConflictoVersionError) y la incrementa. */
  actualizar(tipo: TipoTramite): Promise<TipoTramite>;
  /** Cierra la versión vigente e inserta la nueva, en la transacción en curso. */
  registrarCondiciones(
    tipoId: string,
    cambio: { cerrada: CondicionesTipoTramite; nueva: NuevaVersionCondiciones },
  ): Promise<void>;
}
