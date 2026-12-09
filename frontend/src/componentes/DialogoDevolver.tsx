/**
 * Diálogo para devolver una derivación (T145; 003, historia 4; FR-019 a FR-022). El motivo es
 * siempre obligatorio. La clave de idempotencia es una por diálogo: repetir la confirmación (doble
 * clic o reintento tras un fallo de red) no devuelve dos veces. Si otra persona ya actuó, se
 * muestra el estado actual; si el área de origen se desactivó, el mensaje del servidor lo explica.
 * El motivo queda en el historial inmutable (FR-028): el aviso pide no escribir datos personales.
 */
import { useId, useState, type SyntheticEvent } from 'react';
import { apiDerivacion } from '../api/derivacion';
import { textoCambioDeEstado } from '../etiquetas-derivacion';
import { nuevaClave } from './clave-idempotencia';
import MensajeError from './MensajeError';

export interface PropiedadesDialogoDevolver {
  derivacionId: string;
  codigo: string;
  /** Recibe el nombre del área a la que se devolvió. */
  alDevolver: (nombreArea: string) => void;
  alCerrar: () => void;
}

export default function DialogoDevolver({
  derivacionId,
  codigo,
  alDevolver,
  alCerrar,
}: PropiedadesDialogoDevolver) {
  const [motivo, setMotivo] = useState('');
  const [clave] = useState(nuevaClave);
  const [error, setError] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const idTitulo = useId();

  async function confirmar(e: SyntheticEvent) {
    e.preventDefault();
    const texto = motivo.trim();
    if (!texto) {
      setAviso(null);
      setError(['Escriba el motivo de la devolución.']);
      return;
    }
    setError(null);
    setAviso(null);
    setOcupado(true);
    try {
      const r = await apiDerivacion.devolver(derivacionId, clave, { motivo: texto });
      alDevolver(r.derivaciones[0]?.areaDestino.nombre ?? '');
    } catch (fallo) {
      const conflicto = textoCambioDeEstado(fallo);
      if (conflicto) setAviso(conflicto);
      else setError(fallo);
      setOcupado(false);
    }
  }

  return (
    <div className="dialogo" role="dialog" aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>Devolver {codigo}</h2>
      <MensajeError error={error} />
      {aviso && (
        <p className="error" role="alert">
          {aviso}
        </p>
      )}
      <form onSubmit={(e) => void confirmar(e)}>
        <p className="ayuda">
          La derivación quedará cerrada como devuelta y el expediente volverá a quien se lo derivó.
        </p>
        <label htmlFor="dv-motivo">Motivo</label>
        <p id="dv-aviso" className="ayuda">
          No escriba datos personales: este texto queda en el historial.
        </p>
        <textarea
          id="dv-motivo"
          aria-describedby="dv-aviso"
          required
          maxLength={2000}
          rows={4}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            Confirmar devolución
          </button>
          <button type="button" className="secundario" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
