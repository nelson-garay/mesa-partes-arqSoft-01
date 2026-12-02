/**
 * Aviso de alertas de integridad del historial (T084; FR-029, H2-E6). Cada alerta indica el punto
 * del historial afectado, o el motivo si la verificación terminó con error, y se puede marcar como
 * revisada; entonces deja de mostrarse a todos los administradores.
 */
import { useState } from 'react';
import { ErrorApi } from '../api/cliente';
import { apiHistorial, TEXTO_DEL_HALLAZGO, type AlertaIntegridad } from '../api/historial';

const FECHA = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

function Alerta({
  alerta,
  alRevisar,
}: {
  alerta: AlertaIntegridad;
  alRevisar: () => Promise<void> | void;
}) {
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revisar() {
    setRevisando(true);
    setError(null);
    try {
      await apiHistorial.revisarAlerta(alerta.id);
      await alRevisar();
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo marcar la alerta como revisada.');
      setRevisando(false);
    }
  }

  const alterada = alerta.estado === 'ALTERADA';
  return (
    <article className="alerta-integridad" role="alert">
      <h2>
        {alterada
          ? 'Se detectó una alteración del historial'
          : 'No se pudo confirmar la integridad del historial'}
      </h2>
      <p>
        {alterada && alerta.primeraSecuenciaAfectada !== null
          ? `La verificación del ${FECHA.format(new Date(alerta.creadaEn))} encontró cambios hechos por fuera del sistema a partir del evento N.º ${alerta.primeraSecuenciaAfectada}.`
          : `La verificación del ${FECHA.format(new Date(alerta.creadaEn))} terminó con error.`}
      </p>
      {alerta.hallazgos.length > 0 ? (
        <ul>
          {alerta.hallazgos.map((h) => (
            <li key={h}>{TEXTO_DEL_HALLAZGO[h]}</li>
          ))}
        </ul>
      ) : (
        <p>La verificación no pudo completarse. Vuelva a pedirla y, si se repite, avise a TI.</p>
      )}
      {error && <p className="error">{error}</p>}
      <button type="button" onClick={() => void revisar()} disabled={revisando}>
        Marcar como revisada
      </button>
    </article>
  );
}

export default function AvisoAlertas({
  alertas,
  alRevisar,
}: {
  alertas: AlertaIntegridad[];
  /** Se llama tras revisar una alerta, para volver a cargar las pendientes. */
  alRevisar: () => Promise<void> | void;
}) {
  if (alertas.length === 0) return null;
  return (
    <section className="alertas-integridad" aria-label="Alertas de integridad del historial">
      {alertas.map((a) => (
        <Alerta key={a.id} alerta={a} alRevisar={alRevisar} />
      ))}
    </section>
  );
}
