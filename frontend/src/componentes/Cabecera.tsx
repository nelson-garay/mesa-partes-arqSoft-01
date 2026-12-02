/**
 * Cabecera de las páginas del personal: el sistema, quién ingresó y el botón para cerrar sesión
 * (FR-002), presente en todas las páginas con sesión.
 */
import { useNavigate } from 'react-router';
import { useSesion } from '../sesion/contexto';
import { RUTA_INICIO_SESION } from '../sesion/Guardas';

export default function Cabecera() {
  const { sesion, cerrarSesion } = useSesion();
  const navegar = useNavigate();
  if (!sesion) return null;

  async function salir() {
    await cerrarSesion();
    navegar(RUTA_INICIO_SESION, { replace: true });
  }

  return (
    <header className="cabecera">
      <span className="marca">Mesa de Partes</span>
      <div className="usuario">
        <span>{sesion.usuario.nombreCompleto}</span>
        <button type="button" className="secundario" onClick={() => void salir()}>
          Cerrar sesión
        </button>
      </div>
    </header>
  );
}
