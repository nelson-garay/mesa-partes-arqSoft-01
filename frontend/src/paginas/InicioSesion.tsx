/**
 * Página de inicio de sesión (T068, H1-E1 a H1-E3). Ante cualquier fallo de credenciales muestra
 * el mismo mensaje, sin decir si el usuario existe, está desactivado o bloqueado (FR-006).
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorApi } from '../api/cliente';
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
    <main className="tarjeta">
      <h1>Mesa de Partes</h1>
      <p className="subtitulo">IES Público Manuel Antonio Hierro Pozo · Acceso del personal</p>
      <form onSubmit={(e) => void enviar(e)} noValidate>
        <label htmlFor="nombre-usuario">Usuario</label>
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
        <label htmlFor="contrasena">Contraseña</label>
        <input
          id="contrasena"
          name="contrasena"
          type="password"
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
        <button type="submit" disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
      <p className="subtitulo">
        ¿Quiere presentar un trámite? <Link to={RUTA_PORTAL}>Ir a la mesa de partes virtual</Link>{' '}
        (no necesita cuenta).
      </p>
    </main>
  );
}
