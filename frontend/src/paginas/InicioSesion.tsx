/**
 * Página de inicio de sesión (T068, H1-E1 a H1-E3). Ante cualquier fallo de credenciales muestra
 * el mismo mensaje, sin decir si el usuario existe, está desactivado o bloqueado (FR-006).
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorApi } from '../api/cliente';
import CampoContrasena from '../componentes/CampoContrasena';
import { useSesion } from '../sesion/contexto';
import { RUTA_CAMBIO_CONTRASENA, RUTA_PORTAL } from '../sesion/Guardas';

function mensajeDeError(error: unknown): string {
  if (error instanceof ErrorApi) {
    if (error.status === 401) return 'Usuario o contraseña incorrectos.';
    if (error.status === 429) {
      return 'Demasiados intentos desde este equipo. Espere unos minutos e intente de nuevo.';
    }
    if (error.status === 400) return 'Escriba su usuario y su contraseña.';
    if (error.status === 0) return error.message;
  }
  return 'No se pudo iniciar sesión. Intente nuevamente.';
}

export default function InicioSesion() {
  const { iniciarSesion } = useSesion();
  const navegar = useNavigate();
  const [nombreUsuario, setNombreUsuario] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const sesion = await iniciarSesion(nombreUsuario, contrasena);
      navegar(sesion.debeCambiarContrasena ? RUTA_CAMBIO_CONTRASENA : '/', { replace: true });
    } catch (e) {
      setContrasena('');
      setError(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="login-pagina">
      <header className="login-cabecera">
        <span className="login-escudo" aria-hidden="true" />
        <span className="login-separador" aria-hidden="true" />
        <Link className="login-enlace-portal" to={RUTA_PORTAL}>
          <svg
            className="login-icono"
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M14 4h6v6" />
            <path d="M20 4l-9 9" />
            <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
          </svg>
          Portal público
        </Link>
      </header>
      <div className="login-tarjeta">
        <div className="login-panel" aria-hidden="true">
          <span className="login-escudo login-escudo-grande" />
          <span className="login-linea" />
          <p className="login-panel-titulo">Sistema de gestión documentaria</p>
          <p className="login-panel-frase">Registre, derive y dé seguimiento a cada trámite.</p>
          <svg
            className="login-dibujo"
            focusable="false"
            viewBox="0 0 240 170"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 50a8 8 0 0 1 8-8h50l14 16h120a8 8 0 0 1 8 8v82a8 8 0 0 1-8 8H28a8 8 0 0 1-8-8z" />
            <rect x="60" y="22" width="110" height="100" rx="6" />
            <path d="M80 48h70M80 66h70M80 84h46" />
            <path d="M20 84h200v66a8 8 0 0 1-8 8H28a8 8 0 0 1-8-8z" />
            <path d="M104 118h32" />
          </svg>
        </div>
        <main className="login-formulario">
          <h1>Mesa de Partes</h1>
          <p className="subtitulo">IES Público Manuel Antonio Hierro Pozo · Acceso del personal</p>
          <form onSubmit={(e) => void enviar(e)} noValidate>
            <label htmlFor="nombre-usuario">Usuario</label>
            <div className="login-campo">
              <svg
                className="login-icono"
                aria-hidden="true"
                focusable="false"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20a8 8 0 0 1 16 0" />
              </svg>
              <input
                id="nombre-usuario"
                name="nombreUsuario"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={nombreUsuario}
                onChange={(e) => setNombreUsuario(e.target.value)}
              />
            </div>
            <CampoContrasena
              id="contrasena"
              name="contrasena"
              autoComplete="current-password"
              required
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
            />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="login-enviar" disabled={enviando}>
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
          </form>
          <p className="login-restringido">
            <svg
              className="login-icono"
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            El acceso está restringido al personal autorizado.
          </p>
          <p className="subtitulo login-pie-formulario">
            ¿Quiere presentar un trámite?{' '}
            <Link to={RUTA_PORTAL}>Ir a la mesa de partes virtual</Link> (no necesita cuenta).
          </p>
        </main>
      </div>
      <footer className="login-pie">© 2026 Sistema de gestión documentaria</footer>
    </div>
  );
}
