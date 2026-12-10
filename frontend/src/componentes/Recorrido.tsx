/**
 * Recorrido de un expediente (T126; FR-027, FR-026): cada derivación en orden, con origen, destino,
 * responsable, fecha y hora, finalidad, indicaciones o motivo y estado. Un recorrido parcial (solo
 * la actuación del área) lo dice. Sin datos del administrado.
 */
import type { RecorridoExpediente } from '../api/derivacion';
import { NOMBRES_DE_ESTADO } from '../etiquetas-derivacion';
import EtiquetaFinalidad from './EtiquetaFinalidad';

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

export default function Recorrido({ recorrido }: { recorrido: RecorridoExpediente }) {
  return (
    <div className="recorrido">
      {!recorrido.completo && (
        <p className="aviso" role="note">
          Solo se muestra la actuación de su área.
        </p>
      )}
      {recorrido.derivaciones.length === 0 ? (
        <p>No hay derivaciones para mostrar.</p>
      ) : (
        <ol>
          {recorrido.derivaciones.map((d) => (
            <li key={d.id}>
              <p>
                <strong>{d.areaOrigen.nombre}</strong> → <strong>{d.areaDestino.nombre}</strong>{' '}
                <EtiquetaFinalidad finalidad={d.finalidad} />
                {d.esDevolucion && (
                  <>
                    {' '}
                    <span className="etiqueta">Devolución</span>
                  </>
                )}{' '}
                <span className="etiqueta">{NOMBRES_DE_ESTADO[d.estado]}</span>
              </p>
              <p>
                Derivada por {d.responsable.nombreUsuario} ({d.responsable.rol.toLowerCase()}) el{' '}
                {fechaHora.format(new Date(d.creadaEn))}.
              </p>
              <p>
                <strong>{d.esDevolucion ? 'Motivo' : 'Indicaciones'}:</strong>
              </p>
              <p className="texto-libre">{d.indicaciones}</p>
              {d.recibida && (
                <p>
                  Recepción confirmada por {d.recibida.por} el{' '}
                  {fechaHora.format(new Date(d.recibida.en))}.
                </p>
              )}
              {d.cerrada && (
                <p>
                  Cerrada por {d.cerrada.por} el {fechaHora.format(new Date(d.cerrada.en))}.
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
