/**
 * Diálogo para archivar un expediente (T097; 005, historia 4; FR-031 a FR-040). El motivo es
 * obligatorio (hasta 2000 caracteres) y queda en el historial inmutable, por eso se pide no escribir
 * datos personales. Archivar deja el expediente de solo lectura y no se deshace. La clave de
 * idempotencia es una por diálogo: repetir la confirmación no archiva dos veces. Si otra persona ya
 * archivó o actuó, se muestra el mensaje del servidor.
 */
import { useId, useState, type SyntheticEvent } from 'react';
import { apiArchivo, type ArchivoDelExpediente } from '../api/archivo';
import { nuevaClave } from './clave-idempotencia';
import MensajeError from './MensajeError';

export interface PropiedadesDialogoArchivar {
  expedienteId: string;
  codigo: string;
  alArchivar: (archivo: ArchivoDelExpediente) => void;
  alCerrar: () => void;
}

export default function DialogoArchivar({
  expedienteId,
  codigo,
  alArchivar,
  alCerrar,
}: PropiedadesDialogoArchivar) {
  const [motivo, setMotivo] = useState('');
  const [clave] = useState(nuevaClave);
  const [error, setError] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);
  const idTitulo = useId();

  async function confirmar(e: SyntheticEvent) {
    e.preventDefault();
    const texto = motivo.trim();
    if (!texto) {
      setError(['Escriba el motivo del archivo.']);
      return;
    }
    setError(null);
    setOcupado(true);
    try {
      alArchivar(await apiArchivo.archivar(expedienteId, clave, { motivo: texto }));
    } catch (fallo) {
      setError(fallo);
      setOcupado(false);
    }
  }

  return (
    <div className="dialogo" role="dialog" aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>Archivar {codigo}</h2>
      <MensajeError error={error} />
      <form onSubmit={(e) => void confirmar(e)}>
        <p className="ayuda">
          El expediente quedará de solo lectura y saldrá de las bandejas. Esta acción no se deshace.
          El administrado seguirá viendo su estado como «Archivado».
        </p>
        <label htmlFor="ar-motivo">Motivo</label>
        <p id="ar-aviso" className="ayuda">
          No escriba datos personales: este texto queda en el historial.
        </p>
        <textarea
          id="ar-motivo"
          aria-describedby="ar-aviso"
          required
          maxLength={2000}
          rows={4}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            Confirmar archivo
          </button>
          <button type="button" className="secundario" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
