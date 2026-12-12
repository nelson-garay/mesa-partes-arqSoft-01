/**
 * Detalle de un expediente para el operador (T106; FR-009, FR-017, FR-024, FR-026). Muestra lo
 * presentado, los documentos (la descarga comprueba su huella y, si no coincide, avisa que debe
 * llamarse a TI), la revisión (solo los ingresos virtuales) y los envíos del cargo con su causa,
 * con "Reenviar" solo en los FALLIDOS. No hay rechazo, devolución ni borrado (FR-012). Desde aquí se
 * deriva el ingreso (003, T082); ya derivado, los documentos se listan sin descarga si el área de
 * quien consulta no tiene una derivación vigente (FR-026 de la 003). Mesa de Partes ve siempre el
 * recorrido completo del expediente (FR-027, T129).
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { apiArchivo, type PreparacionArchivo } from '../../api/archivo';
import { guardarArchivo } from '../../api/archivos';
import { ErrorApi } from '../../api/cliente';
import { apiDerivacion, type RecorridoExpediente } from '../../api/derivacion';
import { NOMBRES_DE_CLASE_DOCUMENTO } from '../../api/publico';
import {
  apiRecepcion,
  type CausaEnvio,
  type DetalleExpediente as Detalle,
  type EnvioNotificacion,
} from '../../api/recepcion';
import Cabecera from '../../componentes/Cabecera';
import DialogoArchivar from '../../componentes/DialogoArchivar';
import DialogoDerivar from '../../componentes/DialogoDerivar';
import MensajeError from '../../componentes/MensajeError';
import Recorrido from '../../componentes/Recorrido';
import Tabla from '../../componentes/Tabla';
import { RUTA_BANDEJA } from '../../sesion/Guardas';

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'medium',
  hourCycle: 'h23',
});
const dmy = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;

const TEXTO_CAUSA: Record<CausaEnvio, string> = {
  DESTINATARIO: 'El servidor de correo rechazó la dirección: verifique que esté bien escrita.',
  CONFIGURACION: 'Problema del servidor de correo: avise a TI',
  TEMPORAL: 'El servidor de correo no respondió; se agotaron los reintentos.',
  CONTENIDO_INVALIDO: 'El contenido del correo no se pudo enviar.',
};
const TEXTO_ESTADO: Record<EnvioNotificacion['estado'], string> = {
  PENDIENTE: 'Pendiente',
  ENVIADO: 'Enviado',
  FALLIDO: 'Fallido',
};

const AVISO_ALTERADO =
  'El documento no coincide con su huella o falta en el almacenamiento: no se descargó. Avise al personal de TI.';

export default function DetalleExpediente() {
  const { id = '' } = useParams();
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [aviso2, setAviso2] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [derivando, setDerivando] = useState(false);
  const [archivando, setArchivando] = useState(false);
  const [paraArchivar, setParaArchivar] = useState<PreparacionArchivo | null>(null);
  const [recorrido, setRecorrido] = useState<RecorridoExpediente | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDetalle(await apiRecepcion.detalle(id));
      setRecorrido(await apiDerivacion.recorrido(id).catch(() => null));
      setParaArchivar(await apiArchivo.preparacion(id).catch(() => null));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [id]);

  useEffect(() => {
    let vigente = true;
    apiRecepcion.detalle(id).then(
      (d) => {
        if (!vigente) return;
        setDetalle(d);
        setError(null);
      },
      (e: unknown) => {
        if (vigente) setError(e);
      },
    );
    // El recorrido no oculta el detalle si falla.
    apiDerivacion.recorrido(id).then(
      (r) => vigente && setRecorrido(r),
      () => undefined,
    );
    // Si puede archivar (005, historia 4); un fallo solo oculta el botón.
    apiArchivo.preparacion(id).then(
      (p) => vigente && setParaArchivar(p),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [id]);

  /** Ejecuta una acción del operador; un error se muestra, el aviso anterior se limpia. */
  async function accion(fn: () => Promise<void>, alterado = false) {
    setAviso(null);
    setAviso2(null);
    setError(null);
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      if (alterado && e instanceof ErrorApi && e.problema.codigo === 'DOCUMENTO_ALTERADO') {
        setAviso(AVISO_ALTERADO);
      } else {
        setError(e);
      }
    } finally {
      setOcupado(false);
    }
  }

  const descargar = (documentoId: string, nombre: string) =>
    accion(async () => {
      guardarArchivo(await apiRecepcion.descargarDocumento(id, documentoId), nombre);
    }, true);

  const reimprimir = (codigo: string) =>
    accion(async () => {
      guardarArchivo(await apiRecepcion.reimprimirCargo(id), `cargo-${codigo}-reimpresion.pdf`);
    });

  const marcarRevisado = () =>
    accion(async () => {
      await apiRecepcion.marcarRevisado(id);
      await cargar();
    });

  const reenviar = (envioId: string) =>
    accion(async () => {
      await apiRecepcion.reenviar(id, envioId);
      setAviso2('Se programó un nuevo envío del cargo, sin la clave de consulta.');
      await cargar();
    });

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to={RUTA_BANDEJA}>← Volver a la bandeja</Link>
        </p>
        <h1>Detalle del expediente</h1>
        <MensajeError error={error} />
        {aviso && (
          <p className="error" role="alert">
            {aviso}
          </p>
        )}
        {aviso2 && (
          <p className="exito" role="status">
            {aviso2}
          </p>
        )}
        {detalle && (
          <>
            <section aria-label="Expediente">
              <dl className="cargo">
                <dt>Código del expediente</dt>
                <dd className="destacado">{detalle.codigo}</dd>
                <dt>Canal</dt>
                <dd>{detalle.canal === 'VIRTUAL' ? 'Virtual' : 'Presencial'}</dd>
                <dt>Fecha y hora de recepción</dt>
                <dd>{fechaHora.format(new Date(detalle.recibidoEn))}</dd>
                <dt>Fecha de presentación</dt>
                <dd>{dmy(detalle.fechaPresentacion)}</dd>
                <dt>Trámite</dt>
                <dd>
                  {detalle.condiciones
                    ? `${detalle.condiciones.nombreTipo} (versión ${detalle.condiciones.numeroVersion})`
                    : `${detalle.claseDocumento ? NOMBRES_DE_CLASE_DOCUMENTO[detalle.claseDocumento] : 'Documento'}: ${detalle.asunto ?? ''}`}
                </dd>
                {detalle.condiciones && (
                  <>
                    <dt>Costo vigente al presentar</dt>
                    <dd>
                      {detalle.condiciones.gratuito
                        ? 'Gratuito'
                        : `S/ ${detalle.condiciones.costo}`}
                    </dd>
                  </>
                )}
                {detalle.sinVoucher && (
                  <>
                    <dt>Voucher de pago</dt>
                    <dd>
                      <strong>Recibido sin voucher</strong>
                    </dd>
                  </>
                )}
              </dl>
              {!detalle.derivado &&
                !derivando &&
                paraArchivar?.motivoNoPuede !== 'YA_ARCHIVADO' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAviso2(null);
                      setDerivando(true);
                    }}
                  >
                    Derivar
                  </button>
                )}
              {paraArchivar?.motivoNoPuede === 'YA_ARCHIVADO' && (
                <p className="ayuda" role="note">
                  El expediente está archivado y es de solo lectura.
                </p>
              )}
              {paraArchivar?.puedeArchivar && !archivando && !derivando && (
                <>
                  {' '}
                  <button type="button" className="secundario" onClick={() => setArchivando(true)}>
                    Archivar
                  </button>
                </>
              )}
              {archivando && (
                <DialogoArchivar
                  expedienteId={id}
                  codigo={detalle.codigo}
                  alCerrar={() => setArchivando(false)}
                  alArchivar={() => {
                    setArchivando(false);
                    setAviso2(`El expediente ${detalle.codigo} se archivó.`);
                    void cargar();
                  }}
                />
              )}
              {derivando && (
                <DialogoDerivar
                  expedienteId={id}
                  alCerrar={() => setDerivando(false)}
                  alDerivar={(area) => {
                    setDerivando(false);
                    setAviso2(`El expediente ${detalle.codigo} se derivó a ${area}.`);
                    void cargar();
                  }}
                />
              )}
            </section>

            <section aria-label="Datos del administrado">
              <h2>Datos del administrado</h2>
              <dl className="cargo">
                <dt>Nombre</dt>
                <dd>{detalle.administrado}</dd>
                <dt>Tipo de documento</dt>
                <dd>{detalle.datosAdministrado.tipoDocumento}</dd>
                <dt>Número de documento</dt>
                <dd>{detalle.datosAdministrado.numeroDocumento}</dd>
                {detalle.datosAdministrado.razonSocial && (
                  <>
                    <dt>Entidad</dt>
                    <dd>
                      {detalle.datosAdministrado.razonSocial} (RUC {detalle.datosAdministrado.ruc})
                    </dd>
                  </>
                )}
                <dt>Correo</dt>
                <dd>
                  {detalle.datosAdministrado.correo ? (
                    <>
                      <span>{detalle.datosAdministrado.correo}</span>{' '}
                      <em>
                        {detalle.datosAdministrado.correoVerificado
                          ? 'Correo verificado'
                          : 'Correo sin verificar'}
                      </em>
                    </>
                  ) : (
                    'No dejó correo'
                  )}
                </dd>
                {detalle.datosAdministrado.telefono && (
                  <>
                    <dt>Teléfono</dt>
                    <dd>{detalle.datosAdministrado.telefono}</dd>
                  </>
                )}
              </dl>
            </section>

            <section aria-label="Documentos recibidos">
              <h2>Documentos recibidos</h2>
              {!detalle.documentosDisponibles && (
                <p className="ayuda">
                  El expediente ya fue derivado y su área no puede descargar los documentos.
                </p>
              )}
              <ul className="documentos">
                {detalle.documentos.map((d) => (
                  <li key={d.id}>
                    <span>{d.nombre}</span>{' '}
                    <span className="ayuda">(huella {d.huella.slice(0, 12)}…)</span>{' '}
                    {detalle.documentosDisponibles && (
                      <button
                        type="button"
                        className="secundario"
                        aria-label={`Descargar ${d.nombre}`}
                        disabled={ocupado}
                        onClick={() => void descargar(d.id, d.nombre)}
                      >
                        Descargar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <p>
                <button
                  type="button"
                  className="secundario"
                  disabled={ocupado}
                  onClick={() => void reimprimir(detalle.codigo)}
                >
                  Reimprimir cargo (PDF)
                </button>
              </p>
            </section>

            {detalle.revision && (
              <section aria-label="Revisión">
                <h2>Revisión</h2>
                {detalle.revision.revisado ? (
                  <p>
                    Revisado por {detalle.revision.revisadoPor ?? 'un usuario'} el{' '}
                    {detalle.revision.revisadoEn
                      ? fechaHora.format(new Date(detalle.revision.revisadoEn))
                      : ''}
                    .
                  </p>
                ) : (
                  <>
                    <p>Pendiente de revisión.</p>
                    <button type="button" disabled={ocupado} onClick={() => void marcarRevisado()}>
                      Marcar como revisado
                    </button>
                  </>
                )}
              </section>
            )}

            {recorrido && (
              <section aria-label="Recorrido">
                <h2>Recorrido</h2>
                <Recorrido recorrido={recorrido} />
              </section>
            )}

            <section aria-label="Envíos del cargo">
              <h2>Envíos del cargo por correo</h2>
              {detalle.datosAdministrado.correo ? (
                <Tabla<EnvioNotificacion>
                  titulo="Envíos de correo"
                  filas={detalle.envios}
                  clave={(e) => e.id}
                  vacia="Todavía no hay envíos."
                  columnas={[
                    { titulo: 'Creado', celda: (e) => fechaHora.format(new Date(e.creadoEn)) },
                    { titulo: 'Estado', celda: (e) => TEXTO_ESTADO[e.estado] },
                    { titulo: 'Intentos', celda: (e) => String(e.intentos) },
                    {
                      titulo: 'Detalle',
                      celda: (e) => (e.estado === 'FALLIDO' && e.causa ? TEXTO_CAUSA[e.causa] : ''),
                    },
                    {
                      titulo: 'Acción',
                      celda: (e) =>
                        e.estado === 'FALLIDO' ? (
                          <button
                            type="button"
                            className="secundario"
                            disabled={ocupado}
                            onClick={() => void reenviar(e.id)}
                          >
                            Reenviar
                          </button>
                        ) : null,
                    },
                  ]}
                />
              ) : (
                <p className="ayuda">Sin correo: no se envía el cargo.</p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
