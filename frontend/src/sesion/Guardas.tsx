/**
 * Guardas de rutas (T067). El servidor es quien decide (cada ruta valida la sesión y el rol);
 * estas guardas solo evitan mostrar pantallas que el usuario no puede usar.
 * - RequiereSesion: sin sesión lleva al inicio de sesión; con el cambio de contraseña pendiente
 *   (FR-032) lleva a la página de cambio y no deja ir a otra.
 * - SoloSinSesion: la página de inicio de sesión no se muestra a quien ya ingresó.
 * - RequiereRol: solo los roles indicados (FR-014).
 */
import { Navigate, Outlet, useLocation } from 'react-router';
import type { Rol } from '../api/sesion';
import { useSesion } from './contexto';

export const RUTA_INICIO_SESION = '/iniciar-sesion';
export const RUTA_CAMBIO_CONTRASENA = '/cambiar-contrasena';
/** Portal público del administrado (002): sin sesión. */
export const RUTA_PORTAL = '/tramites';
/** Consulta de seguimiento del administrado (005): pública, sin sesión. */
export const RUTA_SEGUIMIENTO = '/seguimiento';
/** Recepción (002): solo el Operador de Mesa de Partes. */
export const RUTA_REGISTRO_PRESENCIAL = '/recepcion/registro';
export const RUTA_BANDEJA = '/recepcion/bandeja';
export const RUTA_EXPEDIENTES = '/recepcion/expedientes';
export const RUTA_VERIFICACION = '/historial/verificacion';
/** Derivación (003): el personal que deriva y recibe. */
export const RUTA_BANDEJA_AREA = '/derivacion/bandeja';
export const RUTA_DERIVACIONES = '/derivacion/derivaciones';
export const RUTA_ENVIADOS = '/derivacion/enviados';
/** Archivo (005, historia 4): los expedientes que el área archivó. */
export const RUTA_ARCHIVADOS = '/derivacion/archivados';
/** Reportes de expedientes (007): los cuatro roles; el alcance lo decide el servidor (ADR-021). */
export const RUTA_REPORTES = '/reportes';
/** Sin guarda de rol: el servidor responde 403 y registra el intento (FR-015). */
export const RUTA_USUARIOS = '/administracion/usuarios';
export const RUTA_AREAS = '/administracion/areas';
/** Catálogo de tipos de trámite (US5); el aviso de área en uso enlaza a su listado filtrado. */
export const RUTA_TIPOS_TRAMITE = '/administracion/tipos-tramite';

function Cargando() {
  return (
    <p className="cargando" role="status">
      Cargando…
    </p>
  );
}

export function RequiereSesion() {
  const { estado, sesion } = useSesion();
  const ubicacion = useLocation();
  if (estado === 'cargando') return <Cargando />;
  if (!sesion)
    return <Navigate to={RUTA_INICIO_SESION} replace state={{ desde: ubicacion.pathname }} />;
  if (sesion.debeCambiarContrasena && ubicacion.pathname !== RUTA_CAMBIO_CONTRASENA) {
    return <Navigate to={RUTA_CAMBIO_CONTRASENA} replace />;
  }
  return <Outlet />;
}

export function SoloSinSesion() {
  const { estado, sesion } = useSesion();
  if (estado === 'cargando') return <Cargando />;
  if (sesion) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RequiereRol({ roles }: { roles: Rol[] }) {
  const { sesion } = useSesion();
  if (!sesion || !roles.includes(sesion.usuario.rol)) {
    return (
      <p className="aviso" role="alert">
        Su rol no permite usar esta función.
      </p>
    );
  }
  return <Outlet />;
}
