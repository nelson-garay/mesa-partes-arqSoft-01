/**
 * Formulario de subsanación del administrado (004, historia 3; FR-018, FR-020, FR-023, FR-026,
 * FR-035; ADR-025). Vive dentro de la consulta: recibe código y clave desde la memoria de la página
 * y los manda en el cuerpo, sin guardarlos en ningún lado. Cada archivo se declara AGREGA o
 * REEMPLAZA (con la lista de documentos vigentes que presentó). Todo en un solo envío; ante un
 * error se conservan los archivos elegidos para corregir y reintentar con la misma Idempotency-Key.
 * No registra clave ni contenido de archivos en la consola.
 */
import { useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { ErrorApi } from '../api/cliente';
import {
  apiConsulta,
  type CredencialesDeConsulta,
  type DeclaracionDeDocumento,
  type ObservacionPublica,
  type SubsanacionRecibida,
} from '../api/consulta';
import { nuevaClave } from './clave-idempotencia';
import { mensajeDeRechazo } from './motivos-archivo';

export interface PropiedadesFormularioSubsanacion {
  credenciales: CredencialesDeConsulta;
  observacion: ObservacionPublica;
  alSubsanar: (recibida: SubsanacionRecibida) => void;
}

interface Elegido {
  /** Identifica la fila aunque haya dos archivos con el mismo nombre. */
  id: number;
  archivo: File;
  accion: 'AGREGA' | 'REEMPLAZA';
  reemplazaId: string;
}

const NOMBRES_CLASE: Record<string, string> = {
  SOLICITUD: 'Solicitud o documento principal',
  DOCUMENTO: 'Documento adicional',
  VOUCHER: 'Voucher de pago',
  DIGITALIZADO: 'Documento digitalizado',
};

const tamano = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Mensajes en palabras del administrado, sin códigos internos (C5). */
function textoDelError(error: unknown): string {
  if (!(error instanceof ErrorApi)) return 'No se pudo enviar la subsanación. Intente nuevamente.';
  const codigo = error.problema.codigo;
  if (error.status === 401) return 'El código o la clave no son correctos.';
  if (error.status === 429)
    return 'Se hicieron demasiados intentos. Vuelva a intentarlo más tarde.';
  if (error.status === 409) {
    if (codigo === 'SIN_OBSERVACION_VIGENTE') {
      return 'Su trámite ya no tiene una observación pendiente. Haga una nueva consulta.';
    }
    if (codigo === 'EXPEDIENTE_ARCHIVADO') {
      return 'El expediente está archivado y ya no admite documentos.';
    }
    if (codigo === 'REEMPLAZO_NO_VIGENTE') {
      return 'Uno de los documentos que quiere reemplazar ya no es la versión vigente. Haga una nueva consulta y vuelva a elegirlo.';
    }
  }
  if (error.status === 400) {
    return 'Revise los archivos y su declaración: no se pudo enviar. No repita el mismo archivo.';
  }
  if (error.status === 413 || error.status === 422 || error.status === 0) {
    return mensajeDeRechazo(error);
  }
  return 'No se pudo enviar la subsanación. Intente nuevamente.';
}

export default function FormularioSubsanacion({
  credenciales,
  observacion,
  alSubsanar,
}: PropiedadesFormularioSubsanacion) {
  const [elegidos, setElegidos] = useState<Elegido[]>([]);
  const [siguiente, setSiguiente] = useState(1);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [recibida, setRecibida] = useState<SubsanacionRecibida | null>(null);
  // Una por formulario: repetir el envío tras un fallo no duplica nada (FR-026).
  const [clave] = useState(nuevaClave);

  function elegir(e: ChangeEvent<HTMLInputElement>) {
    const nuevos = Array.from(e.target.files ?? []);
    e.target.value = '';
    setAviso(null);
    setElegidos((actuales) => [
      ...actuales,
      ...nuevos.map((archivo, i) => ({
        id: siguiente + i,
        archivo,
        accion: 'AGREGA' as const,
        reemplazaId: '',
      })),
    ]);
    setSiguiente((n) => n + nuevos.length);
  }

  const cambiar = (id: number, cambio: Partial<Elegido>) =>
    setElegidos((lista) => lista.map((x) => (x.id === id ? { ...x, ...cambio } : x)));

  async function enviar(e: SyntheticEvent) {
    e.preventDefault();
    if (elegidos.length === 0) {
      setAviso('Elija al menos un archivo para presentar.');
      return;
    }
    if (elegidos.some((x) => x.accion === 'REEMPLAZA' && !x.reemplazaId)) {
      setAviso('Indique qué documento reemplaza cada archivo que declaró como reemplazo.');
      return;
    }
    const declaraciones: DeclaracionDeDocumento[] = elegidos.map((x) =>
      x.accion === 'REEMPLAZA'
        ? { accion: 'REEMPLAZA', reemplazaDocumentoId: x.reemplazaId }
        : { accion: 'AGREGA' },
    );
    setAviso(null);
    setOcupado(true);
    try {
      const resultado = await apiConsulta.subsanar(
        credenciales,
        declaraciones,
        elegidos.map((x) => x.archivo),
        clave,
      );
      setRecibida(resultado);
      alSubsanar(resultado);
    } catch (error) {
      setAviso(textoDelError(error));
    } finally {
      setOcupado(false);
    }
  }

  if (recibida) {
    return (
      <div className="exito" role="status">
        <p>Su subsanación fue recibida. Presentó:</p>
        <ul>
          {recibida.documentos.map((d, i) => (
            <li key={i}>
              {d.nombre} ({d.accion === 'REEMPLAZA' ? 'reemplaza un documento' : 'documento nuevo'})
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void enviar(e)} autoComplete="off">
      <p className="ayuda">
        Presente todos los documentos en un solo envío. Se aceptan archivos PDF o ZIP de hasta 10 MB
        cada uno. Indique si cada archivo es un documento nuevo o reemplaza uno que ya presentó.
      </p>
      {aviso && (
        <p className="error" role="alert">
          {aviso}
        </p>
      )}
      <label htmlFor="sb-archivos">Archivos a presentar (PDF o ZIP)</label>
      <input
        id="sb-archivos"
        type="file"
        multiple
        accept="application/pdf,application/zip,.pdf,.zip"
        onChange={elegir}
      />
      {elegidos.length > 0 && (
        <ul className="adjuntos" aria-label="Archivos elegidos">
          {elegidos.map((x) => (
            <li key={x.id}>
              <span>{x.archivo.name}</span>{' '}
              <span className="ayuda">({tamano(x.archivo.size)})</span>{' '}
              <button
                type="button"
                className="secundario"
                aria-label={`Quitar ${x.archivo.name}`}
                disabled={ocupado}
                onClick={() => setElegidos((lista) => lista.filter((y) => y.id !== x.id))}
              >
                Quitar
              </button>
              <label htmlFor={`sb-accion-${x.id}`}>Acción de {x.archivo.name}</label>
              <select
                id={`sb-accion-${x.id}`}
                value={x.accion}
                disabled={ocupado}
                onChange={(e) =>
                  cambiar(x.id, {
                    accion: e.target.value === 'REEMPLAZA' ? 'REEMPLAZA' : 'AGREGA',
                    reemplazaId: '',
                  })
                }
              >
                <option value="AGREGA">Agrega un documento nuevo</option>
                {observacion.documentos.length > 0 && (
                  <option value="REEMPLAZA">Reemplaza un documento que presenté</option>
                )}
              </select>
              {x.accion === 'REEMPLAZA' && (
                <>
                  <label htmlFor={`sb-reemplaza-${x.id}`}>
                    Documento que reemplaza {x.archivo.name}
                  </label>
                  <select
                    id={`sb-reemplaza-${x.id}`}
                    value={x.reemplazaId}
                    disabled={ocupado}
                    onChange={(e) => cambiar(x.id, { reemplazaId: e.target.value })}
                  >
                    <option value="">Elija un documento</option>
                    {observacion.documentos.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nombre} ({NOMBRES_CLASE[d.clase] ?? d.clase})
                      </option>
                    ))}
                  </select>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>
          Enviar subsanación
        </button>
      </div>
    </form>
  );
}
