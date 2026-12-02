/**
 * Lista de tipos de trámite (T126; FR-021, FR-020): todos los tipos con su condición vigente,
 * filtrables por estado y por área destino. El aviso de área en uso enlaza aquí con
 * `?areaDestinoId=…` para ver qué tipos usan esa área.
 */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiAreas, type Area } from '../../api/areas';
import {
  apiTiposTramite,
  NOMBRES_DE_ESTADO_TIPO,
  textoDelCosto,
  type EstadoTipoTramite,
  type FiltrosTipos,
  type TipoTramite,
} from '../../api/tipos-tramite';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { RUTA_TIPOS_TRAMITE } from '../../sesion/Guardas';

function filtrosDeLaUrl(parametros: URLSearchParams): FiltrosTipos {
  const filtros: FiltrosTipos = {};
  const estado = parametros.get('estado');
  if (estado === 'ACTIVO' || estado === 'DESACTIVADO') filtros.estado = estado;
  const area = parametros.get('areaDestinoId');
  if (area) filtros.areaDestinoId = area;
  return filtros;
}

export default function Lista() {
  const [parametros] = useSearchParams();
  const [filtros, setFiltros] = useState<FiltrosTipos>(() => filtrosDeLaUrl(parametros));
  const [tipos, setTipos] = useState<TipoTramite[] | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    apiAreas.listar().then(setAreas, () => setAreas([]));
  }, []);

  useEffect(() => {
    let vigente = true;
    apiTiposTramite.listar(filtros).then(
      (datos) => {
        if (!vigente) return;
        setTipos(datos);
        setError(null);
      },
      (e: unknown) => {
        if (!vigente) return;
        setTipos(null);
        setError(e);
      },
    );
    return () => {
      vigente = false;
    };
  }, [filtros]);

  function filtrar(cambio: FiltrosTipos) {
    setFiltros((actuales) => {
      const siguientes = { ...actuales, ...cambio };
      return Object.fromEntries(
        Object.entries(siguientes).filter(([, v]) => v !== undefined && v !== ''),
      ) as FiltrosTipos;
    });
  }

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Tipos de trámite</h1>
        <MensajeError error={error} />
        {!error && (
          <>
            <p>
              <Link to={`${RUTA_TIPOS_TRAMITE}/nuevo`} className="boton">
                Nuevo tipo de trámite
              </Link>
            </p>
            <div className="filtros">
              <div>
                <label htmlFor="filtro-estado">Estado</label>
                <select
                  id="filtro-estado"
                  value={filtros.estado ?? ''}
                  onChange={(e) =>
                    filtrar({ estado: (e.target.value || undefined) as EstadoTipoTramite })
                  }
                >
                  <option value="">Todos</option>
                  <option value="ACTIVO">Activos</option>
                  <option value="DESACTIVADO">Desactivados</option>
                </select>
              </div>
              <div>
                <label htmlFor="filtro-area">Área destino</label>
                <select
                  id="filtro-area"
                  value={filtros.areaDestinoId ?? ''}
                  onChange={(e) => filtrar({ areaDestinoId: e.target.value || undefined })}
                >
                  <option value="">Todas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.estado === 'ACTIVA' ? a.nombre : `${a.nombre} (desactivada)`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        )}
        {tipos && (
          <Tabla<TipoTramite>
            titulo="Tipos de trámite"
            filas={tipos}
            clave={(t) => t.id}
            vacia="No hay tipos de trámite con esos filtros."
            columnas={[
              {
                titulo: 'Nombre',
                celda: (t) => <Link to={`${RUTA_TIPOS_TRAMITE}/${t.id}`}>{t.nombre}</Link>,
              },
              { titulo: 'Costo', celda: (t) => textoDelCosto(t.condicionVigente) },
              {
                titulo: 'Plazo',
                celda: (t) => `${t.condicionVigente.plazoDiasHabiles} días hábiles`,
              },
              { titulo: 'Área destino', celda: (t) => t.condicionVigente.areaDestino.nombre },
              { titulo: 'Estado', celda: (t) => NOMBRES_DE_ESTADO_TIPO[t.estado] },
            ]}
          />
        )}
      </main>
    </div>
  );
}
