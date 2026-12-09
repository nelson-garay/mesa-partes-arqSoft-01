/**
 * Detalle de una derivación para el área (T106; FR-011, FR-013, FR-026, H2-E2, research D5). Muestra
 * la derivación (indicaciones, finalidad, estado) y, si el área tiene una derivación vigente, el
 * expediente: datos del administrado, condiciones y documentos. El voucher y la constancia
 * "recibido sin voucher" solo aparecen si la API los entrega (área de atención). Sin derivación
 * vigente solo queda el registro de la actuación.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { guardarArchivo } from '../../api/archivos';
import { ErrorApi } from '../../api/cliente';
import { apiDerivacion, type DerivacionVista, type DetalleParaArea } from '../../api/derivacion';
import { NOMBRES_DE_CLASE_DOCUMENTO } from '../../api/publico';
import Cabecera from '../../componentes/Cabecera';
import EtiquetaFinalidad from '../../componentes/EtiquetaFinalidad';
import MensajeError from '../../componentes/MensajeError';
import { NOMBRES_DE_ESTADO, textoCambioDeEstado } from '../../etiquetas-derivacion';
import { RUTA_BANDEJA_AREA } from '../../sesion/Guardas';
import { useSesion } from '../../sesion/contexto';

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

const AVISO_ALTERADO =
  'El documento no coincide con su huella o falta en el almacenamiento: no se descargó. Avise al personal de TI.';
const SIN_ACCESO = 'Su área ya no tiene este expediente: solo queda el registro de su actuación.';

export default function DetalleDerivacion() {
  const { id = '' } = useParams();
  const { sesion } = useSesion();
  const [derivacion, setDerivacion] = useState<DerivacionVista | null>(null);
  const [expediente, setExpediente] = useState<DetalleParaArea | null>(null);
  const [sinAcceso, setSinAcceso] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vigente = true;
    (async () => {
      const d = await apiDerivacion.derivacion(id);
      if (!vigente) return;
      setDerivacion(d);
      try {
        const e = await apiDerivacion.expediente(d.expedienteId);
        if (vigente) setExpediente(e);
      } catch (e) {
        if (!vigente) return;
        if (e instanceof ErrorApi && e.status === 403) setSinAcceso(true);
        else setError(e);
      }
    })().catch((e: unknown) => {
      if (vigente) setError(e);
    });
    return () => {
      vigente = false;
    };
  }, [id]);

  async function accion(fn: () => Promise<void>) {
    setAviso(null);
    setExito(null);
    setError(null);
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ErrorApi && e.problema.codigo === 'DOCUMENTO_ALTERADO') {
        setAviso(AVISO_ALTERADO);
      } else {
        const conflicto = textoCambioDeEstado(e);
        if (conflicto) setAviso(conflicto);
        else setError(e);
      }
    } finally {
      setOcupado(false);
    }
  }

  const confirmar = (d: DerivacionVista) =>
    accion(async () => {
      try {
        setDerivacion(await apiDerivacion.confirmarRecepcion(d.id));
        setExito(`Se confirmó la recepción de ${d.expedienteCodigo}.`);
      } catch (e) {
        // Otra persona ya actuó: se muestra el estado actual.
        if (textoCambioDeEstado(e)) setDerivacion(await apiDerivacion.derivacion(d.id));
        throw e;
      }
    });

  const descargar = (expedienteId: string, documentoId: string, nombre: string) =>
    accion(async () => {
      guardarArchivo(await apiDerivacion.descargarDocumento(expedienteId, documentoId), nombre);
    });

  const descargarDeDerivacion = (operacionId: string, nombre: string) =>
    accion(async () => {
      guardarArchivo(await apiDerivacion.descargarDocumentoDerivacion(operacionId), nombre);
    });

  const d = derivacion;
  const esDestino = d !== null && sesion?.usuario.area.id === d.areaDestino.id;

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to={RUTA_BANDEJA_AREA}>← Volver a la bandeja</Link>
        </p>
        <h1>Derivación{d ? ` del expediente ${d.expedienteCodigo}` : ''}</h1>
        <MensajeError error={error} />
        {aviso && (
          <p className="error" role="alert">
            {aviso}
          </p>
        )}
        {exito && (
          <p className="exito" role="status">
            {exito}
          </p>
        )}

        {d && (
          <section aria-label="Derivación">
            <dl className="cargo">
              <dt>Finalidad</dt>
              <dd>
                <EtiquetaFinalidad finalidad={d.finalidad} />
                {d.esDevolucion && (
                  <>
                    {' '}
                    <span className="etiqueta">Devolución</span>
                  </>
                )}
              </dd>
              <dt>Estado</dt>
              <dd>{NOMBRES_DE_ESTADO[d.estado]}</dd>
              <dt>Desde</dt>
              <dd>{d.areaOrigen.nombre}</dd>
              <dt>Hacia</dt>
              <dd>{d.areaDestino.nombre}</dd>
              <dt>Derivada por</dt>
              <dd>
                {d.responsable.nombreUsuario} el {fechaHora.format(new Date(d.creadaEn))}
              </dd>
              <dt>{d.esDevolucion ? 'Motivo' : 'Indicaciones'}</dt>
              <dd className="texto-libre">{d.indicaciones}</dd>
            </dl>
            {d.recibida && (
              <p>
                Recibida por {d.recibida.por} el {fechaHora.format(new Date(d.recibida.en))}.
              </p>
            )}
            {d.cerrada && (
              <p>
                Cerrada por {d.cerrada.por} el {fechaHora.format(new Date(d.cerrada.en))}.
              </p>
            )}
            {d.documento && (
              <p>
                Documento de la derivación: <span>{d.documento.nombre}</span>{' '}
                <button
                  type="button"
                  className="secundario"
                  aria-label={`Descargar ${d.documento.nombre}`}
                  disabled={ocupado}
                  onClick={() => void descargarDeDerivacion(d.operacionId, d.documento!.nombre)}
                >
                  Descargar
                </button>
              </p>
            )}
            {esDestino && d.estado === 'PENDIENTE_RECEPCION' && (
              <button type="button" disabled={ocupado} onClick={() => void confirmar(d)}>
                Confirmar recepción
              </button>
            )}
          </section>
        )}

        {sinAcceso && (
          <p className="aviso" role="note">
            {SIN_ACCESO}
          </p>
        )}

        {expediente && (
          <>
            <section aria-label="Expediente">
              <h2>Expediente</h2>
              <dl className="cargo">
                <dt>Canal</dt>
                <dd>{expediente.canal === 'VIRTUAL' ? 'Virtual' : 'Presencial'}</dd>
                <dt>Fecha y hora de recepción</dt>
                <dd>{fechaHora.format(new Date(expediente.recibidoEn))}</dd>
                <dt>Trámite</dt>
                <dd>
                  {expediente.condiciones
                    ? `${expediente.condiciones.nombreTipo} (versión ${expediente.condiciones.numeroVersion})`
                    : (expediente.tipoTramite ??
                      `${expediente.claseDocumento ? NOMBRES_DE_CLASE_DOCUMENTO[expediente.claseDocumento] : 'Documento'}: ${expediente.asunto ?? ''}`)}
                </dd>
                {expediente.condiciones && (
                  <>
                    <dt>Plazo</dt>
                    <dd>{expediente.condiciones.plazoDiasHabiles} días hábiles</dd>
                  </>
                )}
                {expediente.sinVoucher && (
                  <>
                    <dt>Pago</dt>
                    <dd>
                      <strong>Recibido sin voucher</strong>
                    </dd>
                  </>
                )}
              </dl>
            </section>

            <section aria-label="Datos del administrado">
              <h2>Datos del administrado</h2>
              <dl className="cargo">
                <dt>Nombre</dt>
                <dd>{`${expediente.administrado.nombres} ${expediente.administrado.apellidos}`}</dd>
                <dt>Documento de identidad</dt>
                <dd>
                  {expediente.administrado.tipoDocumento} {expediente.administrado.numeroDocumento}
                </dd>
                {expediente.administrado.entidad && (
                  <>
                    <dt>Entidad</dt>
                    <dd>
                      {expediente.administrado.entidad.razonSocial} (RUC{' '}
                      {expediente.administrado.entidad.ruc})
                    </dd>
                  </>
                )}
                {expediente.administrado.correo && (
                  <>
                    <dt>Correo</dt>
                    <dd>{expediente.administrado.correo}</dd>
                  </>
                )}
                {expediente.administrado.telefono && (
                  <>
                    <dt>Teléfono</dt>
                    <dd>{expediente.administrado.telefono}</dd>
                  </>
                )}
              </dl>
            </section>

            <section aria-label="Documentos recibidos">
              <h2>Documentos recibidos</h2>
              <ul className="documentos">
                {expediente.documentos.map((doc) => (
                  <li key={doc.id}>
                    <span>{doc.nombre}</span>{' '}
                    {doc.clase === 'VOUCHER' && (
                      <>
                        <span className="etiqueta">Voucher de pago</span>{' '}
                      </>
                    )}
                    <button
                      type="button"
                      className="secundario"
                      aria-label={`Descargar ${doc.nombre}`}
                      disabled={ocupado}
                      onClick={() => void descargar(expediente.expedienteId, doc.id, doc.nombre)}
                    >
                      Descargar
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
