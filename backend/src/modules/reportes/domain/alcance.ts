/**
 * Alcance del reporte por rol (T028; ADR-021, research D4; FR-008 a FR-011, SC-003). Función pura, sin
 * reloj ni base de datos: TODA la tabla de permisos vive aquí, así que si el docente cambia los del
 * Administrador o de Dirección (FR-010, [PENDIENTE]) se edita este archivo y su prueba.
 *
 * | Rol                        | Alcance                | `areaId` de la petición |
 * | Operador de Mesa de Partes | GLOBAL, o AREA(filtro) | opcional                |
 * | Usuario de área            | AREA(área de sesión)   | 400 FILTRO_NO_PERMITIDO |
 * | Dirección General          | AREA(área de sesión)   | 400 FILTRO_NO_PERMITIDO |
 * | Administrador del sistema  | GLOBAL                 | 400 FILTRO_NO_PERMITIDO |
 *
 * El `areaId` de la sesión es el único origen del alcance de Usuario de área y de Dirección: ningún valor
 * de la petición lo sustituye. Un `areaId` enviado por quien no puede se rechaza, no se ignora.
 */
import { AccesoDenegadoError, FiltroNoPermitidoError } from '../../../shared/errores.js';
import type { Alcance } from './alcance-tipos.js';

export interface UsuarioParaAlcance {
  rol: string;
  /** El área vigente de la SESIÓN (nunca de la petición). */
  areaId: string;
}

export interface FiltrosParaAlcance {
  /** Lo que envió la petición; `null` si no envió nada. */
  areaId: string | null;
}

export function alcanceDe(usuario: UsuarioParaAlcance, filtros: FiltrosParaAlcance): Alcance {
  const envioArea = filtros.areaId !== null && filtros.areaId !== undefined;
  switch (usuario.rol) {
    case 'OPERADOR_MESA_PARTES':
      return envioArea ? { tipo: 'AREA', areaId: filtros.areaId as string } : { tipo: 'GLOBAL' };
    case 'USUARIO_AREA':
    case 'DIRECCION_GENERAL':
      if (envioArea) throw new FiltroNoPermitidoError();
      return { tipo: 'AREA', areaId: usuario.areaId };
    case 'ADMINISTRADOR_SISTEMA':
      if (envioArea) throw new FiltroNoPermitidoError();
      return { tipo: 'GLOBAL' };
    default:
      throw new AccesoDenegadoError('Su rol no permite consultar el reporte.');
  }
}
