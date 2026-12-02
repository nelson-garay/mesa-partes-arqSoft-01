/**
 * Lista de usuarios (T100; FR-009, FR-035, H3-E8). Filtra por estado, rol, área y búsqueda, y
 * pagina. Cada consulta la registra el servidor en el historial. No hay guarda de rol en la
 * interfaz: si otro rol abre esta dirección, el servidor responde 403 y registra el intento
 * (FR-015, quickstart escenario 6), y la página lo informa.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiAreas, type Area } from '../../api/areas';
import { NOMBRES_DE_ROL, type Rol } from '../../api/sesion';
import {
  apiUsuarios,
  NOMBRES_DE_ESTADO,
  type EstadoUsuario,
  type FiltrosUsuarios,
  type PaginaUsuarios,
  type Usuario,
} from '../../api/usuarios';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { RUTA_USUARIOS } from '../../sesion/Guardas';

const TAMANO_PAGINA = 20;
type Filtros = Omit<FiltrosUsuarios, 'pagina' | 'tamanoPagina'>;

function sinVacios(filtros: Filtros): Filtros {
  return Object.fromEntries(
    Object.entries(filtros).filter(([, v]) => v !== undefined && v !== ''),
  ) as Filtros;
}

const ESTADOS: readonly string[] = ['ACTIVO', 'DESACTIVADO'];

function filtrosDeLaUrl(parametros: URLSearchParams): Filtros {
  const estado = parametros.get('estado');
  const rol = parametros.get('rol');
  return sinVacios({
    estado: estado && ESTADOS.includes(estado) ? (estado as EstadoUsuario) : undefined,
    rol: rol && rol in NOMBRES_DE_ROL ? (rol as Rol) : undefined,
    areaId: parametros.get('areaId') ?? undefined,
    q: parametros.get('q') ?? undefined,
  });
}

export default function Lista() {
  // Filtros iniciales desde la URL: p. ej., el aviso de área en uso enlaza a
  // ?areaId=…&estado=ACTIVO para ver exactamente a quién reasignar (FR-020).
  const [parametros] = useSearchParams();
  const [filtros, setFiltros] = useState<Filtros>(() => filtrosDeLaUrl(parametros));
  const [busqueda, setBusqueda] = useState(() => parametros.get('q') ?? '');
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState<PaginaUsuarios | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    apiAreas.listar().then(setAreas, () => setAreas([]));
  }, []);

  useEffect(() => {
    let vigente = true;
    apiUsuarios.listar({ pagina, ...sinVacios(filtros) }).then(
      (datos) => {
        if (!vigente) return;
        setResultado(datos);
        setError(null);
      },
      (e: unknown) => {
        if (!vigente) return;
        setResultado(null);
        setError(e);
      },
    );
    return () => {
      vigente = false;
    };
  }, [filtros, pagina]);

  function filtrar(cambio: Filtros) {
    setPagina(1);
    setFiltros((actuales) => ({ ...actuales, ...cambio }));
  }

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    filtrar({ q: busqueda.trim() });
  }

  const paginas = resultado ? Math.max(1, Math.ceil(resultado.total / TAMANO_PAGINA)) : 1;

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Usuarios</h1>
        <MensajeError error={error} />
        {!error && (
          <>
            <p>
              <Link to={`${RUTA_USUARIOS}/nuevo`} className="boton">
                Nuevo usuario
              </Link>
            </p>
            <form className="filtros" onSubmit={buscar}>
              <div>
                <label htmlFor="filtro-estado">Estado</label>
                <select
                  id="filtro-estado"
                  value={filtros.estado ?? ''}
                  onChange={(e) =>
                    filtrar({ estado: (e.target.value || undefined) as EstadoUsuario | undefined })
                  }
                >
                  <option value="">Todos</option>
                  <option value="ACTIVO">Activos</option>
                  <option value="DESACTIVADO">Desactivados</option>
                </select>
              </div>
              <div>
                <label htmlFor="filtro-rol">Rol</label>
                <select
                  id="filtro-rol"
                  value={filtros.rol ?? ''}
                  onChange={(e) =>
                    filtrar({ rol: (e.target.value || undefined) as Rol | undefined })
                  }
                >
                  <option value="">Todos</option>
                  {Object.entries(NOMBRES_DE_ROL).map(([valor, nombre]) => (
                    <option key={valor} value={valor}>
                      {nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="filtro-area">Área</label>
                <select
                  id="filtro-area"
                  value={filtros.areaId ?? ''}
                  onChange={(e) => filtrar({ areaId: e.target.value || undefined })}
                >
                  <option value="">Todas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.estado === 'ACTIVA' ? a.nombre : `${a.nombre} (desactivada)`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="filtro-busqueda">Buscar por usuario o nombre</label>
                <input
                  id="filtro-busqueda"
                  type="search"
                  value={busqueda}
                  maxLength={100}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>
              <button type="submit">Buscar</button>
            </form>
          </>
        )}
        {resultado && (
          <>
            <p className="ayuda">
              {resultado.total === 1 ? '1 usuario' : `${resultado.total} usuarios`}
            </p>
            <Tabla<Usuario>
              titulo="Usuarios"
              filas={resultado.elementos}
              clave={(u) => u.id}
              vacia="No hay usuarios con esos filtros."
              columnas={[
                {
                  titulo: 'Usuario',
                  celda: (u) => <Link to={`${RUTA_USUARIOS}/${u.id}`}>{u.nombreUsuario}</Link>,
                },
                { titulo: 'Nombre completo', celda: (u) => u.nombreCompleto },
                { titulo: 'Rol', celda: (u) => NOMBRES_DE_ROL[u.rol] },
                { titulo: 'Área', celda: (u) => u.area.nombre },
                { titulo: 'Estado', celda: (u) => NOMBRES_DE_ESTADO[u.estado] },
              ]}
            />
            {paginas > 1 && (
              <nav className="paginacion" aria-label="Páginas">
                <button
                  type="button"
                  className="secundario"
                  disabled={pagina <= 1}
                  onClick={() => setPagina((p) => p - 1)}
                >
                  Anterior
                </button>
                <span>
                  Página {pagina} de {paginas}
                </span>
                <button
                  type="button"
                  className="secundario"
                  disabled={pagina >= paginas}
                  onClick={() => setPagina((p) => p + 1)}
                >
                  Siguiente
                </button>
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
