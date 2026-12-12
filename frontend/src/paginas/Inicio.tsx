/**
 * Página de inicio del personal: muestra quién ingresó, con su rol y su área vigentes, y permite
 * cerrar la sesión (FR-002). A los administradores les muestra las alertas de integridad sin
 * revisar (FR-029) y el acceso a la verificación a pedido. Las funciones de cada rol se agregan
 * en las historias siguientes.
 */
import { Link } from 'react-router';
import { NOMBRES_DE_ROL } from '../api/sesion';
import AvisoAlertas from '../componentes/AlertaIntegridad';
import Cabecera from '../componentes/Cabecera';
import { useSesion } from '../sesion/contexto';
import { ROLES_DERIVACION } from '../sesion/roles-derivacion';
import {
  RUTA_AREAS,
  RUTA_CAMBIO_CONTRASENA,
  RUTA_BANDEJA,
  RUTA_ARCHIVADOS,
  RUTA_BANDEJA_AREA,
  RUTA_ENVIADOS,
  RUTA_REGISTRO_PRESENCIAL,
  RUTA_TIPOS_TRAMITE,
  RUTA_USUARIOS,
  RUTA_VERIFICACION,
} from '../sesion/Guardas';

export default function Inicio() {
  const { sesion, recargar } = useSesion();
  if (!sesion) return null;
  const { usuario } = sesion;

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        {/* FR-029: las alertas de integridad sin revisar, solo para los administradores. */}
        <AvisoAlertas alertas={sesion.alertasIntegridad ?? []} alRevisar={recargar} />
        <h1>Bienvenido(a), {usuario.nombreCompleto}</h1>
        <dl className="datos">
          <dt>Usuario</dt>
          <dd>{usuario.nombreUsuario}</dd>
          <dt>Rol</dt>
          <dd>{NOMBRES_DE_ROL[usuario.rol]}</dd>
          <dt>Área</dt>
          <dd>{usuario.area.nombre}</dd>
        </dl>
        <ul className="enlaces">
          {usuario.rol === 'ADMINISTRADOR_SISTEMA' && (
            <>
              <li>
                <Link to={RUTA_USUARIOS}>Gestionar usuarios</Link>
              </li>
              <li>
                <Link to={RUTA_AREAS}>Gestionar áreas</Link>
              </li>
              <li>
                <Link to={RUTA_TIPOS_TRAMITE}>Gestionar tipos de trámite</Link>
              </li>
              <li>
                <Link to={RUTA_VERIFICACION}>Verificar la integridad del historial</Link>
              </li>
            </>
          )}
          {usuario.rol === 'OPERADOR_MESA_PARTES' && (
            <>
              <li>
                <Link to={RUTA_BANDEJA}>Bandeja de ingresos virtuales</Link>
              </li>
              <li>
                <Link to={RUTA_REGISTRO_PRESENCIAL}>Registrar un ingreso presencial</Link>
              </li>
            </>
          )}
          {ROLES_DERIVACION.includes(usuario.rol) && (
            <li>
              <Link to={RUTA_BANDEJA_AREA}>Bandeja del área</Link>
            </li>
          )}
          {ROLES_DERIVACION.includes(usuario.rol) && (
            <li>
              <Link to={RUTA_ENVIADOS}>Enviados</Link>
            </li>
          )}
          {ROLES_DERIVACION.includes(usuario.rol) && (
            <li>
              <Link to={RUTA_ARCHIVADOS}>Archivados</Link>
            </li>
          )}
          <li>
            <Link to={RUTA_CAMBIO_CONTRASENA}>Cambiar mi contraseña</Link>
          </li>
        </ul>
      </main>
    </div>
  );
}
