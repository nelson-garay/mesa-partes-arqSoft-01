/**
 * Bandeja del área (T105; FR-009 a FR-011, H2-E1, H2-E3, H2-E4). Por defecto, lo pendiente del
 * área del usuario (pendientes de recepción y de atención recibidas), de la más antigua a la más
 * reciente. Los filtros viven en la dirección. Una derivación cerrada se lista sin el nombre del
 * administrado (FR-026). Desde aquí se confirma la recepción; si otra persona ya actuó, se avisa
 * con el estado actual (research D2).
 */
import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  apiDerivacion,
  type EstadoDerivacion,
  type FiltrosBandejaArea,
  type Finalidad,
  type ItemBandejaArea,
} from '../../api/derivacion';
import { NOMBRES_DE_CLASE_DOCUMENTO } from '../../api/publico';
import Cabecera from '../../componentes/Cabecera';
import EtiquetaFinalidad from '../../componentes/EtiquetaFinalidad';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import {
  NOMBRES_DE_ESTADO,
  NOMBRES_DE_FINALIDAD,
  textoCambioDeEstado,
} from '../../etiquetas-derivacion';
import { RUTA_DERIVACIONES } from '../../sesion/Guardas';

const TAMANO = 20;

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

const ESTADOS = Object.keys(NOMBRES_DE_ESTADO) as EstadoDerivacion[];
const FINALIDADES = Object.keys(NOMBRES_DE_FINALIDAD) as Finalidad[];

/** Lee los filtros de la dirección; lo que falta o no es válido no se envía. */
function filtrosDe(p: URLSearchParams): FiltrosBandejaArea {
  const vista = p.get('vista');
  const estado = p.get('estado') as EstadoDerivacion | null;
  const finalidad = p.get('finalidad') as Finalidad | null;
  const pagina = Number(p.get('pagina'));
  return {
    ...(vista === 'TODAS' || vista === 'PENDIENTES' ? { vista } : {}),
    ...(estado && ESTADOS.includes(estado) ? { estado } : {}),
    ...(finalidad && FINALIDADES.includes(finalidad) ? { finalidad } : {}),
    ...(p.get('desde') ? { desde: p.get('desde')! } : {}),
    ...(p.get('hasta') ? { hasta: p.get('hasta')! } : {}),
    ...(p.get('codigo') ? { codigo: p.get('codigo')! } : {}),
    ...(Number.isInteger(pagina) && pagina > 1 ? { pagina } : {}),
    tamanoPagina: TAMANO,
  };
}

export default function BandejaArea() {
  const [parametros, setParametros] = useSearchParams();
  const [resultado, setResultado] = useState<{
    elementos: ItemBandejaArea[];
    total: number;
  } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [errorAccion, setErrorAccion] = useState<unknown>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [codigo, setCodigo] = useState(parametros.get('codigo') ?? '');
  const [recargas, setRecargas] = useState(0);
  const clave = parametros.toString();

  useEffect(() => {
    let vigente = true;
    apiDerivacion.bandeja(filtrosDe(new URLSearchParams(clave))).then(
      (r) => {
        if (!vigente) return;
        setResultado(r);
        setError(null);
      },
      (e: unknown) => {
        if (vigente) setError(e);
      },
    );
    return () => {
      vigente = false;
    };
  }, [clave, recargas]);

  function cambiar(cambios: Record<string, string>) {
    const siguiente = new URLSearchParams(parametros);
    for (const [k, v] of Object.entries(cambios)) {
      if (v === '') siguiente.delete(k);
      else siguiente.set(k, v);
    }
    // Un filtro nuevo vuelve a la primera página.
    if (!('pagina' in cambios)) siguiente.delete('pagina');
    setParametros(siguiente);
    setExito(null);
    setErrorAccion(null);
  }

  function buscar(e: SyntheticEvent) {
    e.preventDefault();
    cambiar({ codigo: codigo.trim() });
  }

  async function confirmar(item: ItemBandejaArea) {
    setEnCurso(item.id);
    setExito(null);
    setErrorAccion(null);
    try {
      await apiDerivacion.confirmarRecepcion(item.id);
      setExito(`Se confirmó la recepción de ${item.expedienteCodigo}.`);
    } catch (e) {
      setErrorAccion(e);
    } finally {
      setEnCurso(null);
      // En los dos casos la lista vuelve a cargarse: muestra el estado actual.
      setRecargas((n) => n + 1);
    }
  }

  const vista = parametros.get('vista') === 'TODAS' ? 'TODAS' : 'PENDIENTES';
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1);
  const paginas = resultado ? Math.max(1, Math.ceil(resultado.total / TAMANO)) : 1;
  const conflicto = textoCambioDeEstado(errorAccion);

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Bandeja del área</h1>
        <p className="ayuda">
          Expedientes derivados a su área, de la más antigua a la más reciente. Confirme la
          recepción cuando tenga el expediente a su cargo.
        </p>

        <form className="filtros" onSubmit={buscar} aria-label="Filtros de la bandeja del área">
          <div>
            <label htmlFor="f-vista">Mostrar</label>
            <select id="f-vista" value={vista} onChange={(e) => cambiar({ vista: e.target.value })}>
              <option value="PENDIENTES">Pendientes</option>
              <option value="TODAS">Todas</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-estado">Estado</label>
            <select
              id="f-estado"
              value={parametros.get('estado') ?? ''}
              onChange={(e) => cambiar({ estado: e.target.value })}
            >
              <option value="">Todos</option>
              {ESTADOS.map((e) => (
                <option key={e} value={e}>
                  {NOMBRES_DE_ESTADO[e]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-finalidad">Finalidad</label>
            <select
              id="f-finalidad"
              value={parametros.get('finalidad') ?? ''}
              onChange={(e) => cambiar({ finalidad: e.target.value })}
            >
              <option value="">Todas</option>
              {FINALIDADES.map((f) => (
                <option key={f} value={f}>
                  {NOMBRES_DE_FINALIDAD[f]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-desde">Desde</label>
            <input
              id="f-desde"
              type="date"
              value={parametros.get('desde') ?? ''}
              onChange={(e) => cambiar({ desde: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="f-hasta">Hasta</label>
            <input
              id="f-hasta"
              type="date"
              value={parametros.get('hasta') ?? ''}
              onChange={(e) => cambiar({ hasta: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="f-codigo">Código</label>
            <input
              id="f-codigo"
              type="search"
              maxLength={30}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
            />
          </div>
          <div>
            <button type="submit">Buscar</button>
          </div>
        </form>

        <MensajeError error={error} />
        {conflicto ? (
          <p className="error" role="alert">
            {conflicto}
          </p>
        ) : (
          <MensajeError error={errorAccion} />
        )}
        {exito && (
          <p className="exito" role="status">
            {exito}
          </p>
        )}
        {resultado && (
          <>
            <Tabla<ItemBandejaArea>
              titulo="Derivaciones del área"
              filas={resultado.elementos}
              clave={(i) => i.id}
              vacia="No hay derivaciones con esos filtros."
              columnas={[
                {
                  titulo: 'Código',
                  celda: (i) => (
                    <Link to={`${RUTA_DERIVACIONES}/${i.id}`}>{i.expedienteCodigo}</Link>
                  ),
                },
                {
                  titulo: 'Finalidad',
                  celda: (i) => <EtiquetaFinalidad finalidad={i.finalidad} />,
                },
                {
                  titulo: 'Estado',
                  celda: (i) => (
                    <>
                      <span>{NOMBRES_DE_ESTADO[i.estado]}</span>
                      {i.esDevolucion && (
                        <>
                          {' '}
                          <span className="etiqueta">Devolución</span>
                        </>
                      )}
                    </>
                  ),
                },
                { titulo: 'Área de origen', celda: (i) => i.areaOrigen.nombre },
                { titulo: 'Derivada', celda: (i) => fechaHora.format(new Date(i.creadaEn)) },
                {
                  titulo: 'Trámite',
                  celda: (i) =>
                    i.tipoTramite ??
                    (i.claseDocumento
                      ? `${NOMBRES_DE_CLASE_DOCUMENTO[i.claseDocumento]} (fuera del catálogo)`
                      : 'Fuera del catálogo'),
                },
                { titulo: 'Presentado por', celda: (i) => i.administrado ?? '—' },
                {
                  titulo: 'Acción',
                  celda: (i) =>
                    i.estado === 'PENDIENTE_RECEPCION' ? (
                      <button
                        type="button"
                        className="secundario"
                        aria-label={`Confirmar recepción de ${i.expedienteCodigo}`}
                        disabled={enCurso !== null}
                        onClick={() => void confirmar(i)}
                      >
                        Confirmar recepción
                      </button>
                    ) : null,
                },
              ]}
            />
            <nav className="paginacion" aria-label="Páginas">
              <button
                type="button"
                className="secundario"
                disabled={pagina <= 1}
                onClick={() => cambiar({ pagina: String(pagina - 1) })}
              >
                Anterior
              </button>
              <span>
                Página {pagina} de {paginas} ({resultado.total} derivaciones)
              </span>
              <button
                type="button"
                className="secundario"
                disabled={pagina >= paginas}
                onClick={() => cambiar({ pagina: String(pagina + 1) })}
              >
                Siguiente
              </button>
            </nav>
          </>
        )}
      </main>
    </div>
  );
}
