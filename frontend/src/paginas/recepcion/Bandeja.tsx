/**
 * Bandeja de ingresos del operador (T106; FR-025, FR-026). Por defecto, los ingresos VIRTUALES
 * pendientes de revisión, del más antiguo al más reciente. Los filtros viven en la dirección (se
 * pueden compartir y sobreviven a recargar). No hay acciones de rechazo, devolución ni borrado:
 * lo recibido no se modifica (FR-012). La vista "Por derivar" (003, T081) junta los dos canales
 * sin derivar y permite derivar desde la lista.
 */
import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiPublico, NOMBRES_DE_CLASE_DOCUMENTO, type TipoTramitePublico } from '../../api/publico';
import {
  apiRecepcion,
  type FiltroRevision,
  type FiltrosBandeja,
  type ItemBandeja,
} from '../../api/recepcion';
import Cabecera from '../../componentes/Cabecera';
import DialogoDerivar from '../../componentes/DialogoDerivar';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { RUTA_EXPEDIENTES } from '../../sesion/Guardas';

const TAMANO = 20;

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

/** Lee los filtros de la dirección; lo que falta o no es válido no se envía. */
function filtrosDe(parametros: URLSearchParams): FiltrosBandeja {
  const canal = parametros.get('canal');
  const revision = parametros.get('revision');
  const derivacion = parametros.get('derivacion');
  const pagina = Number(parametros.get('pagina'));
  return {
    ...(canal === 'VIRTUAL' || canal === 'PRESENCIAL' || canal === 'TODOS' ? { canal } : {}),
    ...(derivacion === 'PENDIENTE' || derivacion === 'DERIVADO' || derivacion === 'TODOS'
      ? { derivacion }
      : {}),
    ...(revision === 'PENDIENTE' || revision === 'REVISADO' || revision === 'TODOS'
      ? { revision }
      : {}),
    ...(parametros.get('desde') ? { desde: parametros.get('desde')! } : {}),
    ...(parametros.get('hasta') ? { hasta: parametros.get('hasta')! } : {}),
    ...(parametros.get('tipoTramiteId') ? { tipoTramiteId: parametros.get('tipoTramiteId')! } : {}),
    ...(parametros.get('codigo') ? { codigo: parametros.get('codigo')! } : {}),
    ...(Number.isInteger(pagina) && pagina > 1 ? { pagina } : {}),
    tamanoPagina: TAMANO,
  };
}

export default function Bandeja() {
  const [parametros, setParametros] = useSearchParams();
  const [resultado, setResultado] = useState<{ elementos: ItemBandeja[]; total: number } | null>(
    null,
  );
  const [error, setError] = useState<unknown>(null);
  const [tipos, setTipos] = useState<TipoTramitePublico[]>([]);
  const [codigo, setCodigo] = useState(parametros.get('codigo') ?? '');
  const [aDerivar, setADerivar] = useState<ItemBandeja | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [recargas, setRecargas] = useState(0);
  const clave = parametros.toString();

  useEffect(() => {
    let vigente = true;
    apiPublico.tipos().then(
      (t) => {
        if (vigente) setTipos(t);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, []);

  useEffect(() => {
    let vigente = true;
    apiRecepcion.bandeja(filtrosDe(new URLSearchParams(clave))).then(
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
    setADerivar(null);
    setExito(null);
  }

  const porDerivar = parametros.get('derivacion') === 'PENDIENTE';
  const canal = parametros.get('canal') ?? 'VIRTUAL';
  const revision = (parametros.get('revision') as FiltroRevision | null) ?? 'PENDIENTE';
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1);
  const paginas = resultado ? Math.max(1, Math.ceil(resultado.total / TAMANO)) : 1;

  function buscar(e: SyntheticEvent) {
    e.preventDefault();
    cambiar({ codigo: codigo.trim() });
  }

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Bandeja de ingresos</h1>
        <p className="ayuda">
          Del más antiguo al más reciente. Revisar un ingreso no modifica lo que presentó el
          administrado.
        </p>

        <div className="pestanas">
          <button
            type="button"
            className="secundario"
            aria-pressed={!porDerivar}
            onClick={() => cambiar({ derivacion: '', canal: '', revision: '' })}
          >
            Ingresos
          </button>
          <button
            type="button"
            className="secundario"
            aria-pressed={porDerivar}
            onClick={() => cambiar({ derivacion: 'PENDIENTE', canal: 'TODOS', revision: 'TODOS' })}
          >
            Por derivar
          </button>
        </div>

        <form className="filtros" onSubmit={buscar} aria-label="Filtros de la bandeja">
          <div>
            <label htmlFor="f-canal">Canal</label>
            <select id="f-canal" value={canal} onChange={(e) => cambiar({ canal: e.target.value })}>
              <option value="VIRTUAL">Virtual</option>
              <option value="PRESENCIAL">Presencial</option>
              <option value="TODOS">Todos</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-revision">Revisión</label>
            <select
              id="f-revision"
              value={revision}
              onChange={(e) => cambiar({ revision: e.target.value })}
            >
              <option value="PENDIENTE">Pendientes</option>
              <option value="REVISADO">Revisados</option>
              <option value="TODOS">Todos</option>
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
            <label htmlFor="f-tipo">Tipo de trámite</label>
            <select
              id="f-tipo"
              value={parametros.get('tipoTramiteId') ?? ''}
              onChange={(e) => cambiar({ tipoTramiteId: e.target.value })}
            >
              <option value="">Todos</option>
              {tipos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
            </select>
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
        {exito && (
          <p className="exito" role="status">
            {exito}
          </p>
        )}
        {aDerivar && (
          <DialogoDerivar
            key={aDerivar.id}
            expedienteId={aDerivar.id}
            alCerrar={() => setADerivar(null)}
            alDerivar={(area) => {
              setExito(`El expediente ${aDerivar.codigo} se derivó a ${area}.`);
              setADerivar(null);
              setRecargas((n) => n + 1);
            }}
          />
        )}
        {resultado && (
          <>
            <Tabla<ItemBandeja>
              titulo="Ingresos"
              filas={resultado.elementos}
              clave={(i) => i.id}
              vacia="No hay ingresos con esos filtros."
              columnas={[
                {
                  titulo: 'Código',
                  celda: (i) => <Link to={`${RUTA_EXPEDIENTES}/${i.id}`}>{i.codigo}</Link>,
                },
                {
                  titulo: 'Recepción',
                  celda: (i) => fechaHora.format(new Date(i.recibidoEn)),
                },
                {
                  titulo: 'Trámite',
                  celda: (i) =>
                    i.tipoTramite ??
                    (i.claseDocumento
                      ? `${NOMBRES_DE_CLASE_DOCUMENTO[i.claseDocumento]} (fuera del catálogo)`
                      : 'Fuera del catálogo'),
                },
                { titulo: 'Presentado por', celda: (i) => i.administrado },
                {
                  titulo: 'Estado',
                  celda: (i) =>
                    i.canal === 'PRESENCIAL' ? 'Registrado' : i.revisado ? 'Revisado' : 'Pendiente',
                },
                ...(porDerivar
                  ? [
                      {
                        titulo: 'Acción',
                        celda: (i: ItemBandeja) => (
                          <button
                            type="button"
                            className="secundario"
                            aria-label={`Derivar ${i.codigo}`}
                            onClick={() => {
                              setExito(null);
                              setADerivar(i);
                            }}
                          >
                            Derivar
                          </button>
                        ),
                      },
                    ]
                  : []),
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
                Página {pagina} de {paginas} ({resultado.total} ingresos)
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
