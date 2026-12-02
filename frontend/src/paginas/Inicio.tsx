/**
 * Página de inicio del personal: muestra quién ingresó, con su rol y su área vigentes, y permite
 * cerrar la sesión (FR-002). Las funciones de cada rol se agregan en las historias siguientes.
 */
import { Link, useNavigate } from 'react-router';
import { NOMBRES_DE_ROL } from '../api/sesion';
import { useSesion } from '../sesion/contexto';
import { RUTA_CAMBIO_CONTRASENA, RUTA_INICIO_SESION } from '../sesion/Guardas';

export default function Inicio() {
  const { sesion, cerrarSesion } = useSesion();
  const navegar = useNavigate();
  if (!sesion) return null;
  const { usuario } = sesion;

  async function salir() {
    await cerrarSesion();
    navegar(RUTA_INICIO_SESION, { replace: true });
  }

  return (
    <div className="pagina">
      <header className="cabecera">
        <span className="marca">Mesa de Partes</span>
        <div className="usuario">
          <span>{usuario.nombreCompleto}</span>
          <button type="button" className="secundario" onClick={() => void salir()}>
            Cerrar sesión
          </button>
        </div>
      </header>
      <main className="contenido">
        <h1>Bienvenido(a), {usuario.nombreCompleto}</h1>
        <dl className="datos">
          <dt>Usuario</dt>
          <dd>{usuario.nombreUsuario}</dd>
          <dt>Rol</dt>
          <dd>{NOMBRES_DE_ROL[usuario.rol]}</dd>
          <dt>Área</dt>
          <dd>{usuario.area.nombre}</dd>
        </dl>
        <p>
          <Link to={RUTA_CAMBIO_CONTRASENA}>Cambiar mi contraseña</Link>
        </p>
      </main>
    </div>
  );
}
