/**
 * Archivados del área (T098; 005, historia 4; FR-038). Los expedientes que el área archivó, del
 * más reciente al más antiguo, con filtros por fecha y código que viven en la dirección. Solo
 * lectura: no hay acciones sobre un expediente archivado.
 */
import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  apiArchivo,
  type FiltrosArchivados,
  type PaginaArchivados,
  type ResumenArchivado,
} from '../../api/archivo';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';

const TAMANO = 20;

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

/** Lee los filtros de la dirección; lo que falta no se envía. */
function filtrosDe(p: URLSearchParams): FiltrosArchivados {
  const pagina = Number(p.get('pagina'));
  return {
    ...(p.get('desde') ? { desde: p.get('desde')! } : {}),
    ...(p.get('hasta') ? { hasta: p.get('hasta')! } : {}),
    ...(p.get('codigo') ? { codigo: p.get('codigo')! } : {}),
    ...(Number.isInteger(pagina) && pagina > 1 ? { pagina } : {}),
    tamanoPagina: TAMANO,
  };
}

export default function Archivados() {
  const [parametros, setParametros] = useSearchParams();
  const [resultado, setResultado] = useState<PaginaArchivados | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [codigo, setCodigo] = useState(parametros.get('codigo') ?? '');
  const clave = parametros.toString();

  useEffect(() => {
    let vigente = true;
    apiArchivo.archivados(filtrosDe(new URLSearchParams(clave))).then(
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
        <h1>Archivados</h1>
        <p className="ayuda">
          Los expedientes que su área archivó, del más reciente al más antiguo. Son de solo lectura.
        </p>

        <form className="filtros" onSubmit={buscar} aria-label="Filtros de los archivados">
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
            <Tabla<ResumenArchivado>
              titulo="Expedientes archivados por el área"
              filas={resultado.items}
              clave={(i) => i.expedienteId}
              vacia="No hay expedientes archivados con esos filtros."
              columnas={[
                { titulo: 'Código', celda: (i) => i.codigo },
                { titulo: 'Trámite', celda: (i) => i.tipoTramite ?? 'Fuera del catálogo' },
                { titulo: 'Administrado', celda: (i) => i.administrado ?? '—' },
                { titulo: 'Archivado', celda: (i) => fechaHora.format(new Date(i.archivadoEn)) },
                { titulo: 'Por', celda: (i) => i.archivadoPor ?? i.area },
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
                Página {pagina} de {paginas} ({resultado.total} expedientes)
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
