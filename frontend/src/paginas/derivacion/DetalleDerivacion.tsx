/**
 * Detalle de una derivación para el área (T106; FR-011, FR-013, FR-026, H2-E2, research D5). Muestra
 * la derivación (indicaciones, finalidad, estado) y, si el área tiene una derivación vigente, el
 * expediente: datos del administrado, condiciones y documentos. El voucher y la constancia
 * "recibido sin voucher" solo aparecen si la API los entrega (área de atención). Sin derivación
 * vigente solo queda el registro de la actuación. Desde la historia 3, el área que recibió para
 * atención puede derivar ("Derivar", según la preparación) y se muestra el recorrido (FR-027). Desde
 * la historia 4, el área de destino (no Mesa de Partes) puede devolver con un motivo ("Devolver").
 * Desde la 004 (T090; FR-028, FR-029), el área ve la observación más reciente del expediente y, si ya
 * fue subsanada, qué documentos se agregaron o reemplazaron y puede descargar la versión anterior.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { apiArchivo, TEXTOS_NO_PUEDE_ARCHIVAR, type PreparacionArchivo } from '../../api/archivo';
import { guardarArchivo } from '../../api/archivos';
import { ErrorApi } from '../../api/cliente';
import {
  apiDerivacion,
  type DerivacionVista,
  type DetalleParaArea,
  type RecorridoExpediente,
} from '../../api/derivacion';
import {
  apiObservaciones,
  type ObservacionDelArea,
  type VersionReemplazada,
} from '../../api/observaciones';
import { NOMBRES_DE_CLASE_DOCUMENTO } from '../../api/publico';
import { apiRespuestas, type RespuestaDelArea } from '../../api/respuestas';
import Cabecera from '../../componentes/Cabecera';
import DialogoArchivar from '../../componentes/DialogoArchivar';
import DialogoDerivar from '../../componentes/DialogoDerivar';
import DialogoDevolver from '../../componentes/DialogoDevolver';
import DialogoObservar from '../../componentes/DialogoObservar';
import DialogoResponder from '../../componentes/DialogoResponder';
import EtiquetaFinalidad from '../../componentes/EtiquetaFinalidad';
import MensajeError from '../../componentes/MensajeError';
import Recorrido from '../../componentes/Recorrido';
import {
  NOMBRES_DE_AVISO,
  NOMBRES_DE_ESTADO,
  textoCambioDeEstado,
} from '../../etiquetas-derivacion';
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
  const [recorrido, setRecorrido] = useState<RecorridoExpediente | null>(null);
  const [preparado, setPreparado] = useState<{ id: string; puede: boolean } | null>(null);
  const [derivando, setDerivando] = useState(false);
  const [devolviendo, setDevolviendo] = useState(false);
  const [archivando, setArchivando] = useState(false);
  const [paraArchivar, setParaArchivar] = useState<{
    expedienteId: string;
    datos: PreparacionArchivo;
  } | null>(null);
  const [respondiendo, setRespondiendo] = useState<{ corrigeId?: string } | null>(null);
  const [respuestas, setRespuestas] = useState<RespuestaDelArea[]>([]);
  const [puedeResponder, setPuedeResponder] = useState<{
    expedienteId: string;
    tieneCorreo: boolean;
  } | null>(null);
  // Observar (004, historia 1): el expediente para el que la preparación dijo que se puede.
  const [observando, setObservando] = useState(false);
  const [puedeObservar, setPuedeObservar] = useState<string | null>(null);
  // Observaciones del expediente con sus subsanaciones (FR-029); `versionObservaciones` las vuelve a leer.
  const [observaciones, setObservaciones] = useState<{
    expedienteId: string;
    lista: ObservacionDelArea[];
  } | null>(null);
  const [versionObservaciones, setVersionObservaciones] = useState(0);
  const [recargas, setRecargas] = useState(0);
  const area = sesion?.usuario.area.id;
  const rol = sesion?.usuario.rol;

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
      // El recorrido no oculta el registro si falla.
      apiDerivacion.recorrido(d.expedienteId).then(
        (r) => vigente && setRecorrido(r),
        () => undefined,
      );
    })().catch((e: unknown) => {
      if (vigente) setError(e);
    });
    return () => {
      vigente = false;
    };
  }, [id, recargas]);

  // "Derivar" solo se ofrece al área que recibió: la preparación dice si puede (FR-001).
  const derivable =
    derivacion !== null && derivacion.areaDestino.id === area && derivacion.estado === 'RECIBIDA'
      ? derivacion
      : null;
  const derivableId = derivable?.id ?? null;
  const derivableExpedienteId = derivable?.expedienteId ?? null;
  useEffect(() => {
    if (!derivableId || !derivableExpedienteId) return;
    let vigente = true;
    apiDerivacion.preparacion(derivableExpedienteId).then(
      (p) => vigente && setPreparado({ id: derivableId, puede: p.puedeDerivar }),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [derivableId, derivableExpedienteId]);
  const puedeDerivar = derivableId !== null && preparado?.id === derivableId && preparado.puede;

  // Respuestas del expediente y si el área puede responder (005, historia 1). Un fallo no oculta
  // el resto de la pantalla: sin acceso simplemente no hay respuestas ni botón.
  const expedienteId = derivacion?.expedienteId ?? null;
  const puedeActuar =
    derivacion !== null && derivacion.areaDestino.id === area && derivacion.estado === 'RECIBIDA';
  useEffect(() => {
    if (!expedienteId) return;
    let vigente = true;
    apiRespuestas.listar(expedienteId).then(
      (r) => vigente && setRespuestas(r),
      () => undefined,
    );
    if (puedeActuar) {
      apiRespuestas.preparacion(expedienteId).then(
        (p) =>
          vigente &&
          setPuedeResponder(
            p.puedeResponder ? { expedienteId, tieneCorreo: p.tieneCorreo ?? false } : null,
          ),
        () => undefined,
      );
    }
    return () => {
      vigente = false;
    };
  }, [expedienteId, puedeActuar, recargas]);

  // Si puede observar (004, FR-001): solo lo preguntan los roles que pueden observar; Mesa de
  // Partes no tiene esta acción y ni siquiera consulta la preparación (FR-003). Un fallo no oculta
  // el resto de la pantalla: simplemente no hay botón. Depende del estado de la derivación: mientras
  // está pendiente la respuesta es «sin atención vigente», y al confirmar la recepción cambia a «sí»
  // (como en «Archivar»); sin repetir la pregunta, «Observar» no aparecería tras recibir.
  const rolObserva = rol === 'USUARIO_AREA' || rol === 'DIRECCION_GENERAL';
  const estadoDerivacion = derivacion?.estado ?? null;
  useEffect(() => {
    if (!expedienteId || !rolObserva) return;
    let vigente = true;
    apiObservaciones.preparacion(expedienteId).then(
      (p) => vigente && setPuedeObservar(p.puedeObservar ? expedienteId : null),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [expedienteId, rolObserva, recargas, estadoDerivacion]);

  // Observaciones y subsanaciones (004, FR-028, FR-029): la misma regla de acceso por derivación vigente
  // la aplica la API; sin acceso responde 403 y no se muestra nada. Mesa de Partes no las consulta
  // (FR-003): la ruta es del personal de área y una consulta suya solo dejaría un acceso denegado.
  useEffect(() => {
    if (!expedienteId || !rolObserva) return;
    let vigente = true;
    apiObservaciones.listar(expedienteId).then(
      (lista) => vigente && setObservaciones({ expedienteId, lista }),
      () => vigente && setObservaciones(null),
    );
    return () => {
      vigente = false;
    };
  }, [expedienteId, rolObserva, recargas, versionObservaciones]);

  // Si el área puede archivar (005, historia 4): la preparación dice si puede y, si no, por qué.
  // Depende del estado de la derivación: al confirmar la recepción cambia la respuesta.
  useEffect(() => {
    if (!expedienteId) return;
    let vigente = true;
    apiArchivo.preparacion(expedienteId).then(
      (datos) => vigente && setParaArchivar({ expedienteId, datos }),
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [expedienteId, recargas, estadoDerivacion]);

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
        // El recorrido muestra la recepción recién confirmada.
        setRecorrido(await apiDerivacion.recorrido(d.expedienteId).catch(() => null));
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

  // La versión anterior: si la trajo el ingreso se baja por la ruta de Derivación; si la trajo otra
  // subsanación, por la de Observaciones con la subsanación que la incorporó.
  const descargarVersionAnterior = (expedienteId: string, anterior: VersionReemplazada) =>
    accion(async () => {
      if (anterior.origen === 'RECEPCION') {
        guardarArchivo(
          await apiDerivacion.descargarDocumento(expedienteId, anterior.documentoId),
          anterior.nombre,
        );
        return;
      }
      const subsanacion = observaciones?.lista.find((o) =>
        o.subsanacion?.documentos.some((x) => x.id === anterior.documentoId),
      )?.subsanacion;
      if (!subsanacion) throw new Error('No se encontró la subsanación de la versión anterior.');
      guardarArchivo(
        await apiObservaciones.descargarDocumento(
          expedienteId,
          subsanacion.id,
          anterior.documentoId,
        ),
        anterior.nombre,
      );
    });

  const descargarDeSubsanacion = (
    expedienteId: string,
    subsanacionId: string,
    documentoId: string,
    nombre: string,
  ) =>
    accion(async () => {
      guardarArchivo(
        await apiObservaciones.descargarDocumento(expedienteId, subsanacionId, documentoId),
        nombre,
      );
    });

  const d = derivacion;
  // La observación más reciente del expediente; las anteriores son de la fase recortable (FR-030).
  const observacion =
    d !== null && observaciones?.expedienteId === d.expedienteId
      ? (observaciones.lista[0] ?? null)
      : null;
  // Archivado: solo lectura, sin ninguna acción sobre el expediente (RN-04).
  const archivo = expediente?.archivo ?? null;
  const archivado = archivo !== null || paraArchivar?.datos.motivoNoPuede === 'YA_ARCHIVADO';
  const puedeArchivarAqui =
    d !== null &&
    !archivado &&
    paraArchivar?.expedienteId === d.expedienteId &&
    paraArchivar.datos.puedeArchivar;
  const esDestino = d !== null && sesion?.usuario.area.id === d.areaDestino.id;
  // Mesa de Partes no devuelve: solo vuelve a derivar (research D10).
  const puedeDevolver =
    !archivado &&
    esDestino &&
    sesion?.usuario.rol !== 'OPERADOR_MESA_PARTES' &&
    (d.estado === 'PENDIENTE_RECEPCION' || d.estado === 'RECIBIDA');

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
            {!archivado && esDestino && d.estado === 'PENDIENTE_RECEPCION' && (
              <button type="button" disabled={ocupado} onClick={() => void confirmar(d)}>
                Confirmar recepción
              </button>
            )}
            {!archivado && puedeDerivar && !derivando && !devolviendo && (
              <button type="button" disabled={ocupado} onClick={() => setDerivando(true)}>
                Derivar
              </button>
            )}{' '}
            {!archivado && puedeResponder?.expedienteId === d.expedienteId && !respondiendo && (
              <button type="button" disabled={ocupado} onClick={() => setRespondiendo({})}>
                Responder
              </button>
            )}{' '}
            {!archivado && puedeObservar === d.expedienteId && !observando && (
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => setObservando(true)}
              >
                Observar
              </button>
            )}{' '}
            {puedeArchivarAqui && !archivando && (
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => setArchivando(true)}
              >
                Archivar
              </button>
            )}{' '}
            {puedeDevolver && !devolviendo && !derivando && (
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => setDevolviendo(true)}
              >
                Devolver
              </button>
            )}
          </section>
        )}

        {d && derivando && (
          <DialogoDerivar
            expedienteId={d.expedienteId}
            alCerrar={() => setDerivando(false)}
            alDerivar={(nombreArea) => {
              setDerivando(false);
              setExito(`El expediente ${d.expedienteCodigo} se derivó a ${nombreArea}.`);
              // Su derivación quedó cerrada: se vuelve a leer lo que el área aún puede ver.
              setExpediente(null);
              setSinAcceso(false);
              setRecorrido(null);
              setRecargas((n) => n + 1);
            }}
          />
        )}

        {d && archivando && !archivado && (
          <DialogoArchivar
            expedienteId={d.expedienteId}
            codigo={d.expedienteCodigo}
            alCerrar={() => setArchivando(false)}
            alArchivar={() => {
              setArchivando(false);
              setExito(`El expediente ${d.expedienteCodigo} se archivó.`);
              setExpediente(null);
              setSinAcceso(false);
              setParaArchivar(null);
              setRecargas((n) => n + 1);
            }}
          />
        )}

        {d &&
          !archivado &&
          paraArchivar?.expedienteId === d.expedienteId &&
          !paraArchivar.datos.puedeArchivar &&
          paraArchivar.datos.motivoNoPuede &&
          esDestino && (
            <p className="ayuda">
              No se puede archivar: {TEXTOS_NO_PUEDE_ARCHIVAR[paraArchivar.datos.motivoNoPuede]}
            </p>
          )}

        {archivo && (
          <section aria-label="Archivo">
            <h2>Expediente archivado</h2>
            <dl className="cargo">
              <dt>Archivado el</dt>
              <dd>{fechaHora.format(new Date(archivo.archivadoEn))}</dd>
              <dt>Por</dt>
              <dd>
                {archivo.archivadoPor ?? archivo.area} ({archivo.area})
              </dd>
              <dt>Motivo</dt>
              <dd className="texto-libre">{archivo.motivo}</dd>
            </dl>
            <p className="ayuda">El expediente es de solo lectura: no admite más acciones.</p>
          </section>
        )}

        {d && respondiendo && puedeResponder && (
          <DialogoResponder
            expedienteId={d.expedienteId}
            codigo={d.expedienteCodigo}
            tieneCorreo={puedeResponder.tieneCorreo}
            corrigeId={respondiendo.corrigeId}
            alCerrar={() => setRespondiendo(null)}
            alResponder={() => {
              setRespondiendo(null);
              setExito(`Se registró la respuesta del expediente ${d.expedienteCodigo}.`);
              setRecargas((n) => n + 1);
            }}
          />
        )}

        {d && observando && !archivado && (
          <DialogoObservar
            expedienteId={d.expedienteId}
            codigo={d.expedienteCodigo}
            alCerrar={() => setObservando(false)}
            alRegistrar={() => {
              setObservando(false);
              // Ya hay una observación vigente: la preparación dejaría de ofrecer «Observar».
              setPuedeObservar(null);
              setVersionObservaciones((n) => n + 1);
              setExito(`Se observó el expediente ${d.expedienteCodigo}.`);
            }}
          />
        )}

        {d && devolviendo && (
          <DialogoDevolver
            derivacionId={d.id}
            codigo={d.expedienteCodigo}
            alCerrar={() => setDevolviendo(false)}
            alDevolver={(nombreArea) => {
              setDevolviendo(false);
              setExito(`El expediente ${d.expedienteCodigo} se devolvió a ${nombreArea}.`);
              // La derivación quedó cerrada: se vuelve a leer lo que el área aún puede ver.
              setExpediente(null);
              setSinAcceso(false);
              setRecorrido(null);
              setPreparado(null);
              setRecargas((n) => n + 1);
            }}
          />
        )}

        {sinAcceso && (
          <p className="aviso" role="note">
            {SIN_ACCESO}
          </p>
        )}

        {d && observacion && (
          <section aria-label="Observación">
            <h2>Observación</h2>
            <dl className="cargo">
              <dt>Estado</dt>
              <dd>{observacion.vigente ? 'Vigente (sin subsanar)' : 'Subsanada'}</dd>
              <dt>Motivo</dt>
              <dd className="texto-libre">{observacion.motivo}</dd>
              <dt>Observada por</dt>
              <dd>
                {observacion.area} el {fechaHora.format(new Date(observacion.registradaEn))}
              </dd>
            </dl>
            <p>Aviso al administrado: {NOMBRES_DE_AVISO[observacion.aviso.estado]}</p>
            {observacion.subsanacion && (
              <>
                <h3>
                  Subsanación recibida el{' '}
                  {fechaHora.format(new Date(observacion.subsanacion.recibidaEn))}
                </h3>
                <ul className="documentos">
                  {observacion.subsanacion.documentos.map((doc) => (
                    <li key={doc.id}>
                      <span>{doc.nombre}</span>{' '}
                      <span className="etiqueta">
                        {doc.accion === 'AGREGA'
                          ? 'Agrega'
                          : `Reemplaza a ${doc.reemplaza?.nombre ?? 'un documento'}`}
                      </span>{' '}
                      <button
                        type="button"
                        className="secundario"
                        aria-label={`Descargar ${doc.nombre}`}
                        disabled={ocupado}
                        onClick={() =>
                          void descargarDeSubsanacion(
                            d.expedienteId,
                            observacion.subsanacion!.id,
                            doc.id,
                            doc.nombre,
                          )
                        }
                      >
                        Descargar
                      </button>
                      {doc.reemplaza && (
                        <>
                          {' '}
                          <button
                            type="button"
                            className="secundario"
                            aria-label={`Descargar versión anterior ${doc.reemplaza.nombre}`}
                            disabled={ocupado}
                            onClick={() =>
                              void descargarVersionAnterior(d.expedienteId, doc.reemplaza!)
                            }
                          >
                            Descargar versión anterior
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}

        {respuestas.length > 0 && (
          <section aria-label="Respuestas">
            <h2>Respuestas</h2>
            <ul className="documentos">
              {respuestas.map((r) => (
                <li key={r.id}>
                  <p>
                    <strong>{r.area.nombre}</strong> · {r.responsable.nombreUsuario} ·{' '}
                    {fechaHora.format(new Date(r.registradaEn))}
                    {r.corrigeId && <span className="etiqueta">Corrección</span>}
                  </p>
                  <p className="texto-libre">{r.texto}</p>
                  {r.documentos.map((doc) => (
                    <p key={doc.id}>
                      <span>{doc.nombre}</span>{' '}
                      <button
                        type="button"
                        className="secundario"
                        aria-label={`Descargar ${doc.nombre}`}
                        disabled={ocupado}
                        onClick={() =>
                          void accion(async () => {
                            guardarArchivo(
                              await apiRespuestas.descargarDocumento(r.expedienteId, r.id, doc.id),
                              doc.nombre,
                            );
                          })
                        }
                      >
                        Descargar
                      </button>
                    </p>
                  ))}
                  <p>Aviso al administrado: {NOMBRES_DE_AVISO[r.aviso.estado]}</p>
                  {!archivado &&
                    puedeResponder?.expedienteId === r.expedienteId &&
                    r.area.id === area && (
                      <button
                        type="button"
                        className="secundario"
                        disabled={ocupado || respondiendo !== null}
                        onClick={() => setRespondiendo({ corrigeId: r.id })}
                      >
                        Corregir
                      </button>
                    )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {recorrido && (
          <section aria-label="Recorrido">
            <h2>Recorrido</h2>
            <Recorrido recorrido={recorrido} />
          </section>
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
