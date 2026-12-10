/**
 * Enviados del área (T127; FR-031, H3-E8). Lo que el área derivó, de la más reciente a la más
 * antigua, con el estado ACTUAL de cada derivación: pendiente de recepción, recibida (con quién y
 * cuándo), devuelta (con el motivo) o derivada. Sin documentos ni datos del administrado; para eso
 * rige FR-026. Los filtros viven en la dirección.
 */
import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  apiDerivacion,
  type EstadoDerivacion,
  type FiltrosEnviados,
  type ItemEnviado,
} from '../../api/derivacion';
import { NOMBRES_DE_CLASE_DOCUMENTO } from '../../api/publico';
import Cabecera from '../../componentes/Cabecera';
import EtiquetaFinalidad from '../../componentes/EtiquetaFinalidad';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { NOMBRES_DE_ESTADO } from '../../etiquetas-derivacion';
import { RUTA_DERIVACIONES } from '../../sesion/Guardas';

const TAMANO = 20;

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

const ESTADOS = Object.keys(NOMBRES_DE_ESTADO) as EstadoDerivacion[];

/** Lee los filtros de la dirección; lo que falta o no es válido no se envía. */
function filtrosDe(p: URLSearchParams): FiltrosEnviados {
  const estado = p.get('estado') as EstadoDerivacion | null;
  const pagina = Number(p.get('pagina'));
  return {
    ...(estado && ESTADOS.includes(estado) ? { estado } : {}),
    ...(p.get('desde') ? { desde: p.get('desde')! } : {}),
    ...(p.get('hasta') ? { hasta: p.get('hasta')! } : {}),
    ...(p.get('codigo') ? { codigo: p.get('codigo')! } : {}),
    ...(Number.isInteger(pagina) && pagina > 1 ? { pagina } : {}),
    tamanoPagina: TAMANO,
  };
}

export default function Enviados() {
  const [parametros, setParametros] = useSearchParams();
  const [resultado, setResultado] = useState<{ elementos: ItemEnviado[]; total: number } | null>(
    null,
  );
  const [error, setError] = useState<unknown>(null);
  const [codigo, setCodigo] = useState(parametros.get('codigo') ?? '');
  const clave = parametros.toString();

  useEffect(() => {
    let vigente = true;
    apiDerivacion.enviados(filtrosDe(new URLSearchParams(clave))).then(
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
  }, [clave]);

  function cambiar(cambios: Record<string, string>) {
    const siguiente = new URLSearchParams(parametros);
    for (const [k, v] of Object.entries(cambios)) {
      if (v === '') siguiente.delete(k);
      else siguiente.set(k, v);
    }
    // Un filtro nuevo vuelve a la primera página.
    if (!('pagina' in cambios)) siguiente.delete('pagina');
    setParametros(siguiente);
  }

  function buscar(e: SyntheticEvent) {
    e.preventDefault();
    cambiar({ codigo: codigo.trim() });
  }

  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1);
  const paginas = resultado ? Math.max(1, Math.ceil(resultado.total / TAMANO)) : 1;

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Enviados</h1>
        <p className="ayuda">
          Lo que su área derivó, de la más reciente a la más antigua, con el estado actual de cada
          derivación.
        </p>

        <form className="filtros" onSubmit={buscar} aria-label="Filtros de los enviados">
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
        {resultado && (
          <>
            <Tabla<ItemEnviado>
              titulo="Derivaciones enviadas por el área"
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
                  titulo: 'Trámite',
                  celda: (i) =>
                    i.tipoTramite ??
                    (i.claseDocumento
                      ? `${NOMBRES_DE_CLASE_DOCUMENTO[i.claseDocumento]} (fuera del catálogo)`
                      : 'Fuera del catálogo'),
                },
                { titulo: 'Destino', celda: (i) => i.areaDestino.nombre },
                { titulo: 'Enviada', celda: (i) => fechaHora.format(new Date(i.creadaEn)) },
                {
                  titulo: 'Finalidad',
                  celda: (i) => (
                    <>
                      <EtiquetaFinalidad finalidad={i.finalidad} />
                      {i.esDevolucion && (
                        <>
                          {' '}
                          <span className="etiqueta">Devolución</span>
                        </>
                      )}
                    </>
                  ),
                },
                {
                  titulo: 'Estado',
                  celda: (i) => (
                    <>
                      <span>{NOMBRES_DE_ESTADO[i.estado]}</span>
                      {i.estado === 'RECIBIDA' && i.recibida && (
                        <small className="ayuda">
                          {' '}
                          Recibida por {i.recibida.por} el{' '}
                          {fechaHora.format(new Date(i.recibida.en))}
                        </small>
                      )}
                      {i.estado === 'DEVUELTA' && i.motivoDevolucion && (
                        <small className="ayuda"> Motivo: {i.motivoDevolucion}</small>
                      )}
                    </>
                  ),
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
