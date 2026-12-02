/**
 * Mensaje de error común (T101): traduce una respuesta problem+json (RFC 9457) a palabras del
 * personal. 412: otro administrador modificó el registro, con el botón para recargarlo
 * (research D6); 403 por el rol (FR-015); 422 con los motivos de la contraseña (FR-033); 400 con
 * el error de cada campo. También muestra una lista de errores de validación propios del
 * formulario.
 */
import { ErrorApi } from '../api/cliente';
import { textoDelMotivo } from './motivos-contrasena';

export const TEXTO_REGISTRO_MODIFICADO =
  'Otro administrador modificó este registro. Recargue para ver los cambios.';
export const TEXTO_ROL_NO_PERMITIDO = 'Su rol no permite usar esta función.';

function mensajes(error: unknown): string[] {
  if (Array.isArray(error)) return error.map(String);
  if (!(error instanceof ErrorApi)) return ['Ocurrió un error inesperado. Intente nuevamente.'];
  const { problema } = error;
  if (error.status === 412) return [TEXTO_REGISTRO_MODIFICADO];
  if (error.status === 403 && problema.codigo === 'ACCESO_DENEGADO') {
    return [TEXTO_ROL_NO_PERMITIDO];
  }
  if (error.status === 422 && problema.motivos?.length) {
    return problema.motivos.map((m) => textoDelMotivo(m, problema.minimo));
  }
  if (error.status === 400 && problema.errores?.length) {
    return problema.errores.map((e) => e.mensaje);
  }
  return [error.message];
}

export interface PropiedadesMensajeError {
  error: unknown;
  /** Si se indica, ante un 412 ofrece recargar el registro. */
  alRecargar?: () => void;
}

export default function MensajeError({ error, alRecargar }: PropiedadesMensajeError) {
  if (error === null || error === undefined) return null;
  const lista = mensajes(error);
  const modificado = error instanceof ErrorApi && error.status === 412;
  return (
    <div className="error" role="alert">
      {lista.length === 1 ? (
        <p>{lista[0]}</p>
      ) : (
        <ul>
          {lista.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {modificado && alRecargar && (
        <button type="button" className="secundario" onClick={alRecargar}>
          Recargar
        </button>
      )}
    </div>
  );
}
