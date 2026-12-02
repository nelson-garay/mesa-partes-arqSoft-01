/**
 * Página de cambio de contraseña (T068; FR-032, FR-033, H1-E7 a H1-E9). Muestra cada motivo de
 * rechazo que devuelve el servidor, con el mínimo vigente (que es configurable).
 */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ErrorApi } from '../api/cliente';
import { apiSesion } from '../api/sesion';
import { useSesion } from '../sesion/contexto';

function textoDelMotivo(motivo: string, minimo: number | undefined): string {
  switch (motivo) {
    case 'MUY_CORTA':
      return `Es muy corta: debe tener al menos ${minimo ?? 15} caracteres.`;
    case 'MUY_LARGA':
      return 'Es muy larga: el máximo es de 128 caracteres.';
    case 'BLOQUEADA':
      return 'Es una contraseña común o contiene un término del instituto.';
    case 'IGUAL_AL_USUARIO':
      return 'No debe contener su nombre de usuario.';
    case 'IGUAL_A_LA_ASIGNADA':
      return 'Debe ser distinta de la contraseña que le asignó el administrador.';
    case 'CONTRASENA_ACTUAL_INCORRECTA':
      return 'La contraseña actual no es correcta.';
    default:
      return 'La contraseña no cumple la política del sistema.';
  }
}

export default function CambioContrasena() {
  const { sesion, recargar, cerrarSesion } = useSesion();
  const navegar = useNavigate();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const obligatorio = sesion?.debeCambiarContrasena ?? false;

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (nueva !== repetida) {
      setErrores(['Las contraseñas nuevas no coinciden.']);
      return;
    }
    setErrores([]);
    setEnviando(true);
    try {
      await apiSesion.cambiarContrasena(actual, nueva);
      await recargar();
      navegar('/', { replace: true });
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 422) {
        const { motivos = [], minimo } = e.problema;
        setErrores(motivos.map((m) => textoDelMotivo(m, minimo)));
      } else if (e instanceof ErrorApi && e.status === 400) {
        setErrores(['Complete los tres campos.']);
      } else {
        setErrores(['No se pudo cambiar la contraseña. Intente nuevamente.']);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="tarjeta">
      <h1>Cambiar contraseña</h1>
      {obligatorio && (
        <p className="aviso">
          Debe cambiar la contraseña que le asignó el administrador antes de continuar.
        </p>
      )}
      <p className="ayuda">
        Use una frase larga y fácil de recordar. Se aceptan espacios y tildes; no use su nombre de
        usuario ni palabras del instituto.
      </p>
      <form onSubmit={(e) => void enviar(e)} noValidate>
        <label htmlFor="contrasena-actual">Contraseña actual</label>
        <input
          id="contrasena-actual"
          type="password"
          autoComplete="current-password"
          value={actual}
          onChange={(e) => setActual(e.target.value)}
        />
        <label htmlFor="contrasena-nueva">Contraseña nueva</label>
        <input
          id="contrasena-nueva"
          type="password"
          autoComplete="new-password"
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
        />
        <label htmlFor="contrasena-repetida">Repita la contraseña nueva</label>
        <input
          id="contrasena-repetida"
          type="password"
          autoComplete="new-password"
          value={repetida}
          onChange={(e) => setRepetida(e.target.value)}
        />
        {errores.length > 0 && (
          <div className="error" role="alert">
            {errores.length === 1 ? (
              <p>{errores[0]}</p>
            ) : (
              <ul>
                {errores.map((texto) => (
                  <li key={texto}>{texto}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </form>
      {obligatorio && (
        <button type="button" className="secundario" onClick={() => void cerrarSesion()}>
          Cerrar sesión
        </button>
      )}
    </main>
  );
}
