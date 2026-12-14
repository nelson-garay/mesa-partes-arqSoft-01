/**
 * Diálogo para observar un expediente desde el área (004, historia 1; FR-001, FR-002, FR-009,
 * FR-011, FR-036). El motivo es obligatorio (hasta 2000 caracteres) y lo ve el administrado en su
 * consulta: no viaja por correo. Una Idempotency-Key por diálogo: repetir la confirmación no
 * registra dos observaciones. Tras registrar se muestra el estado del aviso al administrado.
 * Solo el detalle de la derivación lo ofrece, y solo si la preparación dice `puedeObservar`.
 */
import { useId, useState, type SyntheticEvent } from 'react';
import { apiObservaciones, type ObservacionRegistrada } from '../api/observaciones';
import { NOMBRES_DE_AVISO } from '../etiquetas-derivacion';
import { nuevaClave } from './clave-idempotencia';
import MensajeError from './MensajeError';

export const MAXIMO_MOTIVO = 2000;

export interface PropiedadesDialogoObservar {
  expedienteId: string;
  codigo: string;
  /** Se llama al cerrar el resultado, con la observación registrada. */
  alRegistrar: (observacion: ObservacionRegistrada) => void;
  alCerrar: () => void;
}

export default function DialogoObservar({
  expedienteId,
  codigo,
  alRegistrar,
  alCerrar,
}: PropiedadesDialogoObservar) {
  const [motivo, setMotivo] = useState('');
  const [clave] = useState(nuevaClave);
  const [error, setError] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);
  const [registrada, setRegistrada] = useState<ObservacionRegistrada | null>(null);
  const idTitulo = useId();

  async function confirmar(e: SyntheticEvent) {
    e.preventDefault();
    const contenido = motivo.trim();
    if (!contenido) {
      setError(['Escriba el motivo de la observación.']);
      return;
    }
    setError(null);
    setOcupado(true);
    try {
      setRegistrada(await apiObservaciones.registrar(expedienteId, clave, contenido));
    } catch (fallo) {
      setError(fallo);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="dialogo" role="dialog" aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>Observar {codigo}</h2>
      {registrada ? (
        <>
          <p className="exito" role="status">
            La observación quedó registrada.
          </p>
          <p>Aviso al administrado: {NOMBRES_DE_AVISO[registrada.aviso.estado]}</p>
          <div className="acciones">
            <button type="button" onClick={() => alRegistrar(registrada)}>
              Listo
            </button>
          </div>
        </>
      ) : (
        <>
          <MensajeError error={error} />
          <form onSubmit={(e) => void confirmar(e)}>
            <p className="ayuda">
              El motivo lo verá el administrado y no viaja por correo: el aviso por correo solo le
              indica que consulte su trámite. Redáctelo pensando en él.
            </p>
            <label htmlFor="ob-motivo">Motivo de la observación</label>
            <textarea
              id="ob-motivo"
              required
              maxLength={MAXIMO_MOTIVO}
              rows={6}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <p className="ayuda">
              {motivo.length} / {MAXIMO_MOTIVO}
            </p>
            <div className="acciones">
              <button type="submit" disabled={ocupado}>
                Registrar observación
              </button>
              <button type="button" className="secundario" disabled={ocupado} onClick={alCerrar}>
                Cancelar
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
