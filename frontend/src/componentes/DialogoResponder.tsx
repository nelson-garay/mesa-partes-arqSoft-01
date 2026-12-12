/**
 * Diálogo para responder un expediente desde el área (T035; 005, historia 1; FR-001 a FR-010). El
 * texto es obligatorio; los adjuntos son PDF y se suben al confirmar (los ya subidos se conservan
 * si el registro falla, para reintentar sin subirlos de nuevo). La clave de idempotencia es una
 * por diálogo: repetir la confirmación no registra dos respuestas. Si el expediente tiene correo se
 * avisa que se notificará al administrado; si no, que no hay a quién avisar. Una corrección crea una
 * respuesta nueva que enlaza a la anterior: la anterior no se modifica.
 */
import { useId, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { apiRespuestas, type RespuestaDelArea } from '../api/respuestas';
import { nuevaClave } from './clave-idempotencia';
import MensajeError from './MensajeError';

export interface PropiedadesDialogoResponder {
  expedienteId: string;
  codigo: string;
  /** El expediente tiene correo del administrado (según la preparación). */
  tieneCorreo: boolean;
  /** Respuesta anterior que se corrige. */
  corrigeId?: string | undefined;
  alResponder: (respuesta: RespuestaDelArea) => void;
  alCerrar: () => void;
}

export default function DialogoResponder({
  expedienteId,
  codigo,
  tieneCorreo,
  corrigeId,
  alResponder,
  alCerrar,
}: PropiedadesDialogoResponder) {
  const [texto, setTexto] = useState('');
  const [archivos, setArchivos] = useState<File[]>([]);
  // Subidos en un intento anterior que falló: no se vuelven a subir.
  const [subidos, setSubidos] = useState<Map<File, string>>(new Map());
  const [clave] = useState(nuevaClave);
  const [error, setError] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const idTitulo = useId();

  function elegir(e: ChangeEvent<HTMLInputElement>) {
    setArchivos(Array.from(e.target.files ?? []));
  }

  async function confirmar(e: SyntheticEvent) {
    e.preventDefault();
    const contenido = texto.trim();
    if (!contenido) {
      setAviso(null);
      setError(['Escriba el texto de la respuesta.']);
      return;
    }
    setError(null);
    setAviso(null);
    setOcupado(true);
    try {
      const ids: string[] = [];
      const ahora = new Map(subidos);
      for (const archivo of archivos) {
        let id = ahora.get(archivo);
        if (!id) {
          id = (await apiRespuestas.subirAdjunto(archivo)).id;
          ahora.set(archivo, id);
          setSubidos(new Map(ahora));
        }
        ids.push(id);
      }
      const respuesta = await apiRespuestas.responder(expedienteId, clave, {
        texto: contenido,
        ...(ids.length > 0 ? { adjuntos: ids } : {}),
        ...(corrigeId ? { corrigeId } : {}),
      });
      alResponder(respuesta);
    } catch (fallo) {
      setError(fallo);
      setOcupado(false);
    }
  }

  return (
    <div className="dialogo" role="dialog" aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>
        {corrigeId ? 'Corregir respuesta de' : 'Responder'} {codigo}
      </h2>
      <MensajeError error={error} />
      {aviso && (
        <p className="error" role="alert">
          {aviso}
        </p>
      )}
      <form onSubmit={(e) => void confirmar(e)}>
        <p className="ayuda">
          {tieneCorreo
            ? 'Se avisará por correo al administrado que ya hay una respuesta (sin el contenido).'
            : 'El expediente no tiene correo: no se enviará aviso al administrado.'}
        </p>
        {corrigeId && (
          <p className="ayuda">
            La corrección se registra como una respuesta nueva; la anterior no se modifica.
          </p>
        )}
        <label htmlFor="rs-texto">Texto de la respuesta</label>
        <textarea
          id="rs-texto"
          required
          maxLength={5000}
          rows={6}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <label htmlFor="rs-adjuntos">Adjuntos (PDF, opcional)</label>
        <input id="rs-adjuntos" type="file" accept="application/pdf" multiple onChange={elegir} />
        <div className="acciones">
          <button type="submit" disabled={ocupado}>
            Confirmar respuesta
          </button>
          <button type="button" className="secundario" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
