/**
 * Verificación del correo con un código de un solo uso (FR-004, research D6). El correo y el
 * código escritos son del asistente, así un error no obliga a escribirlos de nuevo. Después de
 * pedir el código se muestra SIEMPRE qué hacer si no llega (caso límite de la spec): el envío es
 * en segundo plano y el formulario no sabe si el servidor de correo respondió.
 */
import { useState } from 'react';
import { ErrorApi } from '../api/cliente';
import { apiPublico } from '../api/publico';

export const AVISO_CODIGO_NO_LLEGA =
  'Si el código no llega en unos minutos, revise su carpeta de correo no deseado, pida otro código más tarde o presente su trámite en ventanilla.';

interface Props {
  correo: string;
  onCorreo: (correo: string) => void;
  /** Se llama con el token de envío cuando el código es correcto. */
  onVerificado: (correo: string, tokenEnvio: string) => void;
}

function mensajeDeCodigo(error: unknown): string {
  if (error instanceof ErrorApi) {
    const { problema } = error;
    if (error.status === 422 && problema.codigo === 'CODIGO_INCORRECTO') {
      const n = Number(problema.intentosRestantes ?? 0);
      return `El código no es correcto. Le quedan ${n} ${n === 1 ? 'intento' : 'intentos'}.`;
    }
    if (error.status === 422 && problema.codigo === 'CODIGO_VENCIDO') {
      return 'El código venció o ya se usó. Pida un código nuevo.';
    }
    if (error.status === 422 && problema.codigo === 'INTENTOS_AGOTADOS') {
      return 'Se agotaron los intentos de este código. Pida un código nuevo.';
    }
    if (error.status === 404) return 'No se encontró la verificación. Pida un código nuevo.';
    if (error.status === 400 || error.status === 429 || error.status === 0) return error.message;
  }
  return 'No se pudo completar la verificación. Intente nuevamente.';
}

export default function VerificacionCorreo({ correo, onCorreo, onVerificado }: Props) {
  const [verificacionId, setVerificacionId] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function pedir() {
    setError(null);
    setOcupado(true);
    try {
      const r = await apiPublico.pedirCodigo(correo.trim().toLowerCase());
      setVerificacionId(r.id);
      setCodigo('');
    } catch (e) {
      setError(
        e instanceof ErrorApi && [400, 429, 0].includes(e.status)
          ? e.message
          : 'No se pudo enviar el código. Intente nuevamente.',
      );
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    if (!verificacionId) return;
    setError(null);
    setOcupado(true);
    try {
      const r = await apiPublico.confirmarCodigo(verificacionId, codigo.trim());
      onVerificado(correo.trim().toLowerCase(), r.tokenEnvio);
    } catch (e) {
      setError(mensajeDeCodigo(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div>
      <label htmlFor="correo">Correo electrónico</label>
      <input
        id="correo"
        type="email"
        autoComplete="email"
        value={correo}
        disabled={ocupado}
        onChange={(e) => onCorreo(e.target.value)}
      />
      {!verificacionId && (
        <button
          type="button"
          disabled={ocupado || correo.trim() === ''}
          onClick={() => void pedir()}
        >
          Enviar código
        </button>
      )}
      {verificacionId && (
        <>
          <p className="ayuda" role="status">
            {AVISO_CODIGO_NO_LLEGA}
          </p>
          <label htmlFor="codigo">Código de 6 dígitos</label>
          <input
            id="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
          />
          <div className="acciones">
            <button
              type="button"
              disabled={ocupado || !/^\d{6}$/.test(codigo)}
              onClick={() => void confirmar()}
            >
              Confirmar código
            </button>
            <button
              type="button"
              className="secundario"
              disabled={ocupado}
              onClick={() => void pedir()}
            >
              Pedir otro código
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
