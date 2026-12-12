/**
 * Recorrido del expediente en lenguaje del administrado (T070; FR-013): fecha y hora de Lima, área
 * y texto de cada paso. Los textos vienen ya redactados del servidor.
 */
import type { PasoPublico } from '../api/consulta';

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

export default function RecorridoPublico({ pasos }: { pasos: PasoPublico[] }) {
  return (
    <ol className="recorrido">
      {pasos.map((p, i) => (
        <li key={`${p.en}-${i}`}>
          <time dateTime={p.en}>{fechaHora.format(new Date(p.en))}</time> —{' '}
          <strong>{p.texto}</strong>
        </li>
      ))}
    </ol>
  );
}
