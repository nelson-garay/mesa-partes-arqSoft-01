/**
 * Consulta de seguimiento del administrado (T070; historia 3; FR-012 a FR-019). Sin sesión, con
 * código y clave. Las credenciales viven solo en el estado de React: no se escriben en la URL, en
 * `localStorage`, en cookies ni en el historial del navegador, y se descartan al cerrar la consulta.
 * Dos errores distintos y sin detalle: «el código o la clave no son correctos» (igual para un código
 * inexistente) y el bloqueo «más tarde», SIN hora (FR-016, research D4).
 */
import { useState, type SyntheticEvent } from 'react';
import { guardarArchivo } from '../../api/archivos';
import { ErrorApi } from '../../api/cliente';
import {
  apiConsulta,
  type CredencialesDeConsulta,
  type SeguimientoPublico,
  type SubsanacionRecibida,
} from '../../api/consulta';
import FormularioSubsanacion from '../../componentes/FormularioSubsanacion';
import MarcoPortal from '../../componentes/MarcoPortal';
import MensajeError from '../../componentes/MensajeError';
import RecorridoPublico from '../../componentes/RecorridoPublico';

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

const tamano = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

type Fallo =
  { tipo: 'NO_AUTORIZADO' | 'BLOQUEADO'; texto: string } | { tipo: 'OTRO'; error: unknown };

function interpretar(error: unknown): Fallo {
  if (error instanceof ErrorApi) {
    if (error.problema.codigo === 'CONSULTA_NO_AUTORIZADA') {
      return { tipo: 'NO_AUTORIZADO', texto: 'El código o la clave no son correctos.' };
    }
    if (error.problema.codigo === 'CONSULTA_BLOQUEADA') {
      // Sin hora ni cuenta regresiva: el servidor no dice cuánto falta (FR-016).
      return {
        tipo: 'BLOQUEADO',
        texto: 'Se hicieron demasiados intentos. Vuelva a intentarlo más tarde.',
      };
    }
  }
  return { tipo: 'OTRO', error };
}

export default function Seguimiento() {
  const [codigo, setCodigo] = useState('');
  const [clave, setClave] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  // Solo en memoria: sirven para descargar y se descartan al cerrar la consulta.
  const [credenciales, setCredenciales] = useState<CredencialesDeConsulta | null>(null);
  const [seguimiento, setSeguimiento] = useState<SeguimientoPublico | null>(null);
  // Lo que se presentó en esta consulta (004): se muestra cuando la observación ya se cerró.
  const [subsanada, setSubsanada] = useState<SubsanacionRecibida | null>(null);

  async function consultar(e: SyntheticEvent) {
    e.preventDefault();
    setFallo(null);
    setConsultando(true);
    const enviadas = { codigo: codigo.trim(), clave: clave.trim() };
    try {
      setSeguimiento(await apiConsulta.consultar(enviadas));
      setCredenciales(enviadas);
      setClave('');
    } catch (error) {
      setFallo(interpretar(error));
    } finally {
      setConsultando(false);
    }
  }

  async function descargar(documentoId: string, nombre: string) {
    if (!credenciales) return;
    setFallo(null);
    try {
      guardarArchivo(await apiConsulta.descargarDocumento(documentoId, credenciales), nombre);
    } catch (error) {
      setFallo(interpretar(error));
    }
  }

  // Tras subsanar se vuelve a consultar: la observación cerrada deja de mostrarse. Si la
  // consulta falla, se queda la confirmación del formulario (la subsanación ya está registrada).
  async function alSubsanar(recibida: SubsanacionRecibida) {
    setSubsanada(recibida);
    if (!credenciales) return;
    try {
      setSeguimiento(await apiConsulta.consultar(credenciales));
    } catch {
      // Sin ruido: no se registra nada, y la clave nunca va a la consola.
    }
  }

  function nuevaConsulta() {
    setSeguimiento(null);
    setSubsanada(null);
    setCredenciales(null);
    setCodigo('');
    setClave('');
    setFallo(null);
  }

  return (
    <MarcoPortal>
      <h1>Consulte su trámite</h1>
      {fallo && fallo.tipo !== 'OTRO' && (
        <p className="error" role="alert">
          {fallo.texto}
        </p>
      )}
      {fallo?.tipo === 'OTRO' && <MensajeError error={fallo.error} />}

      {!seguimiento && (
        <form onSubmit={(e) => void consultar(e)} autoComplete="off">
          <p className="ayuda">
            Escriba el código de su expediente y la clave de consulta que recibió al presentar su
            trámite.
          </p>
          <label htmlFor="sg-codigo">Código del expediente</label>
          <input
            id="sg-codigo"
            name="codigo"
            required
            maxLength={40}
            autoComplete="off"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
          />
          <label htmlFor="sg-clave">Clave de consulta</label>
          <input
            id="sg-clave"
            name="clave"
            type="password"
            required
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
          <div className="acciones">
            <button type="submit" disabled={consultando}>
              Consultar
            </button>
          </div>
        </form>
      )}

      {seguimiento && (
        <>
          <section aria-label="Estado del trámite">
            <h2>Expediente {seguimiento.codigo}</h2>
            <dl className="cargo">
              <dt>Estado</dt>
              <dd>
                <strong>{seguimiento.estadoTexto}</strong>
              </dd>
              <dt>Área actual</dt>
              <dd>{seguimiento.areaActual}</dd>
              {seguimiento.tipoTramite && (
                <>
                  <dt>Trámite</dt>
                  <dd>{seguimiento.tipoTramite}</dd>
                </>
              )}
              <dt>Recibido</dt>
              <dd>{fechaHora.format(new Date(seguimiento.recibidoEn))}</dd>
            </dl>
          </section>

          {seguimiento.observacion && (
            <>
              <section aria-label="Observación de su trámite" className="aviso">
                <h2>Su trámite tiene una observación</h2>
                <p>
                  Registrada el {fechaHora.format(new Date(seguimiento.observacion.desde))}. Para
                  que su trámite continúe, presente lo que se le pide:
                </p>
                <p className="texto-libre">{seguimiento.observacion.motivo}</p>
              </section>
              {credenciales && (
                <section aria-label="Subsanar la observación">
                  <h2>Presentar la subsanación</h2>
                  <FormularioSubsanacion
                    credenciales={credenciales}
                    observacion={seguimiento.observacion}
                    alSubsanar={(r) => void alSubsanar(r)}
                  />
                </section>
              )}
            </>
          )}
          {!seguimiento.observacion && subsanada && (
            <section aria-label="Subsanación presentada" className="exito" role="status">
              <p>Su subsanación fue recibida. Presentó:</p>
              <ul>
                {subsanada.documentos.map((d, i) => (
                  <li key={i}>
                    {d.nombre} (
                    {d.accion === 'REEMPLAZA' ? 'reemplaza un documento' : 'documento nuevo'})
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Recorrido">
            <h2>Recorrido</h2>
            <RecorridoPublico pasos={seguimiento.recorrido} />
          </section>

          <section aria-label="Respuestas">
            <h2>Respuestas</h2>
            {seguimiento.respuestas.length === 0 ? (
              <p>Aún no hay respuestas.</p>
            ) : (
              <ul className="documentos">
                {seguimiento.respuestas.map((r) => (
                  <li key={r.id}>
                    <p>
                      <strong>{r.area}</strong> · {fechaHora.format(new Date(r.en))}
                    </p>
                    <p className="texto-libre">{r.texto}</p>
                    {r.documentos.map((d) => (
                      <p key={d.id}>
                        <span>
                          {d.nombre} ({tamano(d.tamanoBytes)})
                        </span>{' '}
                        <button
                          type="button"
                          className="secundario"
                          aria-label={`Descargar ${d.nombre}`}
                          onClick={() => void descargar(d.id, d.nombre)}
                        >
                          Descargar
                        </button>
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <button type="button" className="secundario" onClick={nuevaConsulta}>
            Nueva consulta
          </button>
        </>
      )}
    </MarcoPortal>
  );
}
