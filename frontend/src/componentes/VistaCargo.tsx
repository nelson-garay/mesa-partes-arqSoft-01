/**
 * Cargo de recepción en pantalla (FR-016, FR-017). La clave de consulta se muestra UNA vez, con el
 * aviso de guardarla (nadie puede recuperarla), y permite descargar el PDF que la incluye. El
 * cargo, sin la clave, llega también por correo.
 */
import { useState } from 'react';
import { ErrorApi } from '../api/cliente';
import { apiPublico, NOMBRES_DE_CLASE_DOCUMENTO, type Cargo } from '../api/publico';

interface Props {
  cargo: Cargo;
  /** Solo en la respuesta de la presentación; nunca se vuelve a mostrar. */
  claveConsulta?: string | undefined;
}

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'medium',
  hourCycle: 'h23',
});
const dmy = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;

export default function VistaCargo({ cargo, claveConsulta }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);

  async function descargar() {
    if (!claveConsulta) return;
    setError(null);
    setDescargando(true);
    try {
      const pdf = await apiPublico.descargarCargo(cargo.id, claveConsulta);
      const url = URL.createObjectURL(pdf);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `cargo-${cargo.codigo}.pdf`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo descargar el cargo.');
    } finally {
      setDescargando(false);
    }
  }

  return (
    <section aria-label="Cargo de recepción">
      <dl className="cargo">
        <dt>Código del expediente</dt>
        <dd className="destacado">{cargo.codigo}</dd>
        <dt>Fecha y hora de recepción</dt>
        <dd>{fechaHora.format(new Date(cargo.recibidoEn))}</dd>
        <dt>Fecha de presentación</dt>
        <dd>{dmy(cargo.fechaPresentacion)}</dd>
        <dt>Trámite</dt>
        <dd>
          {cargo.condiciones
            ? cargo.condiciones.nombreTipo
            : `${cargo.claseDocumento ? NOMBRES_DE_CLASE_DOCUMENTO[cargo.claseDocumento] : 'Documento'}: ${cargo.asunto ?? ''}`}
        </dd>
        <dt>Presentado por</dt>
        <dd>{cargo.administrado}</dd>
        <dt>Documentos recibidos</dt>
        <dd>
          <ul>
            {cargo.documentos.map((d) => (
              <li key={d.id}>
                {d.nombre} <span className="ayuda">(huella {d.huella.slice(0, 12)}…)</span>
              </li>
            ))}
          </ul>
        </dd>
      </dl>

      {claveConsulta ? (
        <div className="clave-consulta">
          <p>
            <strong>Su clave de consulta</strong>
          </p>
          <p className="clave" aria-label="Clave de consulta">
            {claveConsulta}
          </p>
          <p className="aviso">
            Guarde esta clave ahora: es la única vez que se muestra y no se puede recuperar. Le
            servirá para consultar su expediente y para obtener de nuevo este cargo.
          </p>
          <button type="button" disabled={descargando} onClick={() => void descargar()}>
            Descargar cargo en PDF
          </button>
        </div>
      ) : (
        <p className="ayuda">
          La clave de consulta ya se entregó y no se vuelve a mostrar. Revise el cargo que llegó a
          su correo.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
