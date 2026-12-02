/**
 * Llamadas a /tipos-tramite (contracts/openapi.yaml › TipoTramite, Condiciones,
 * CondicionesEntrada). Los ofrecibles los puede consultar cualquier usuario autenticado; el resto
 * es del Administrador del sistema, con la versión leída en If-Match (research D6).
 */
import { solicitar, type Respuesta } from './cliente';

export type EstadoTipoTramite = 'ACTIVO' | 'DESACTIVADO';

export const NOMBRES_DE_ESTADO_TIPO: Record<EstadoTipoTramite, string> = {
  ACTIVO: 'Activo',
  DESACTIVADO: 'Desactivado',
};

export interface Condiciones {
  id: string;
  numeroVersion: number;
  requisitos: string[];
  /** Soles con dos decimales; "0.00" es gratuito. */
  costo: string;
  gratuito: boolean;
  plazoDiasHabiles: number;
  areaDestino: { id: string; nombre: string };
  vigenteDesde: string;
  vigenteHasta: string | null;
}

export interface TipoTramite {
  id: string;
  nombre: string;
  estado: EstadoTipoTramite;
  version: number;
  condicionVigente: Condiciones;
}

export interface EntradaCondiciones {
  requisitos: string[];
  costo: string;
  plazoDiasHabiles: number;
  areaDestinoId: string;
}

export interface FiltrosTipos {
  estado?: EstadoTipoTramite;
  areaDestinoId?: string;
}

/** "Gratuito" o "S/ 12.50". */
export const textoDelCosto = (c: Pick<Condiciones, 'costo' | 'gratuito'>) =>
  c.gratuito ? 'Gratuito' : `S/ ${c.costo}`;

export const apiTiposTramite = {
  async listar(filtros: FiltrosTipos): Promise<TipoTramite[]> {
    const parametros = new URLSearchParams();
    for (const [clave, valor] of Object.entries(filtros)) {
      if (valor) parametros.set(clave, String(valor));
    }
    const consulta = parametros.toString();
    return (
      await solicitar<TipoTramite[]>('GET', `/tipos-tramite${consulta ? `?${consulta}` : ''}`)
    ).datos;
  },
  async ofrecibles(): Promise<TipoTramite[]> {
    return (await solicitar<TipoTramite[]>('GET', '/tipos-tramite/ofrecibles')).datos;
  },
  obtener(id: string): Promise<Respuesta<TipoTramite>> {
    return solicitar<TipoTramite>('GET', `/tipos-tramite/${id}`);
  },
  crear(datos: EntradaCondiciones & { nombre: string }): Promise<Respuesta<TipoTramite>> {
    return solicitar<TipoTramite>('POST', '/tipos-tramite', { cuerpo: datos });
  },
  renombrar(id: string, etag: string, nombre: string): Promise<Respuesta<TipoTramite>> {
    return solicitar<TipoTramite>('PATCH', `/tipos-tramite/${id}`, {
      cuerpo: { nombre },
      ifMatch: etag,
    });
  },
  cambiarCondiciones(
    id: string,
    etag: string,
    condiciones: EntradaCondiciones,
  ): Promise<Respuesta<TipoTramite>> {
    return solicitar<TipoTramite>('PUT', `/tipos-tramite/${id}/condiciones`, {
      cuerpo: condiciones,
      ifMatch: etag,
    });
  },
  cambiarEstado(
    id: string,
    etag: string,
    estado: EstadoTipoTramite,
  ): Promise<Respuesta<TipoTramite>> {
    return solicitar<TipoTramite>('PUT', `/tipos-tramite/${id}/estado`, {
      cuerpo: { estado },
      ifMatch: etag,
    });
  },
  /** Todas las versiones o, con `vigenteEn` (ISO), solo la que regía en esa fecha. */
  async versiones(id: string, vigenteEn?: string): Promise<Condiciones[]> {
    const consulta = vigenteEn ? `?vigenteEn=${encodeURIComponent(vigenteEn)}` : '';
    return (await solicitar<Condiciones[]>('GET', `/tipos-tramite/${id}/condiciones${consulta}`))
      .datos;
  },
};
