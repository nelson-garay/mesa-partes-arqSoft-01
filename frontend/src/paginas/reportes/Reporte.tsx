/**
 * Reporte de expedientes (007, historia 1; FR-001, FR-003, FR-005, FR-007, FR-014, FR-016).
 * Conteos por periodo de ingreso (día, mes o año) y por estado ACTUAL. Siempre se muestran el total,
 * los cuatro estados y «Pendientes»; el filtro de estado solo destaca una fila (decisión F). Sin
 * datos son ceros, no un error. Ver el reporte no deja evento en el historial (FR-016).
 * `acciones` es el lugar donde la Fase 4 puede colgar su botón sin editar este archivo.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { Link } from 'react-router';
import { apiAreas, type Area } from '../../api/areas';
import {
  apiReportes,
  ESTADOS_PUBLICOS,
  NOMBRES_DE_ESTADO_PUBLICO,
  type EstadoPublico,
  type FiltrosReporte,
  type Reporte,
  type TipoPeriodo,
} from '../../api/reportes';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import { useSesion } from '../../sesion/contexto';

const ANIO_MINIMO = 2000;
const ANIO_MAXIMO = 2100;

const NOMBRES_PERIODO: Record<TipoPeriodo, string> = {
  DIA: 'Día',
  MES: 'Mes',
  ANIO: 'Año',
};

const fechaHora = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
});

/** Hoy en hora de Lima, como AAAA-MM-DD. */
function hoyEnLima(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
}

function valorInicial(periodo: TipoPeriodo): string {
  const hoy = hoyEnLima();
  return periodo === 'DIA' ? hoy : periodo === 'MES' ? hoy.slice(0, 7) : hoy.slice(0, 4);
}

/** Mensaje de error del valor, o null si es válido. El servidor vuelve a validar todo. */
function errorDelValor(periodo: TipoPeriodo, valor: string): string | null {
  const formato = { DIA: /^\d{4}-\d{2}-\d{2}$/, MES: /^\d{4}-\d{2}$/, ANIO: /^\d{4}$/ }[periodo];
  if (!formato.test(valor)) return `Indique ${NOMBRES_PERIODO[periodo].toLowerCase()} completo.`;
  const anio = Number(valor.slice(0, 4));
  if (anio < ANIO_MINIMO || anio > ANIO_MAXIMO) {
    return `El año debe estar entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}.`;
  }
  return null;
}

export interface PropiedadesReporte {
  /** Acciones adicionales junto al reporte (la Fase 4 cuelga aquí su botón). Vacío por defecto. */
  acciones?: ReactNode;
}

export default function ReporteExpedientes({ acciones }: PropiedadesReporte) {
  const { sesion } = useSesion();
  const esOperador = sesion?.usuario.rol === 'OPERADOR_MESA_PARTES';

  const [periodo, setPeriodo] = useState<TipoPeriodo>('MES');
  const [valor, setValor] = useState(() => valorInicial('MES'));
  const [estado, setEstado] = useState<EstadoPublico | ''>('');
  const [areaId, setAreaId] = useState('');
  const [areas, setAreas] = useState<Area[]>([]);
  const [reporte, setReporte] = useState<Reporte | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [errorLocal, setErrorLocal] = useState<string[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const pedido = useRef(0);

  const consultar = useCallback(async (filtros: FiltrosReporte) => {
    const este = ++pedido.current;
    setCargando(true);
    try {
      const r = await apiReportes.expedientes(filtros);
      if (este !== pedido.current) return;
      setReporte(r);
      setError(null);
    } catch (e) {
      if (este !== pedido.current) return;
      setError(e);
    } finally {
      if (este === pedido.current) setCargando(false);
    }
  }, []);

  // Primera carga: el mes actual, en hora de Lima, para el alcance de la sesión. Si la persona ya
  // consultó otra cosa antes de que llegue, esta respuesta se descarta.
  useEffect(() => {
    let vigente = true;
    apiReportes.expedientes({ periodo: 'MES', valor: valorInicial('MES') }).then(
      (r) => {
        if (!vigente || pedido.current > 0) return;
        setReporte(r);
        setError(null);
      },
      (e: unknown) => {
        if (vigente && pedido.current === 0) setError(e);
      },
    );
    return () => {
      vigente = false;
    };
  }, []);

  // La lista de áreas solo la necesita el Operador.
  useEffect(() => {
    if (!esOperador) return;
    let vigente = true;
    apiAreas.listar().then(
      (lista) => {
        if (vigente) setAreas(lista);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [esOperador]);

  function cambiarPeriodo(nuevo: TipoPeriodo) {
    setPeriodo(nuevo);
    setValor(valorInicial(nuevo));
    setErrorLocal(null);
  }

  function enviar(e: SyntheticEvent) {
    e.preventDefault();
    const mensaje = errorDelValor(periodo, valor);
    if (mensaje) {
      setErrorLocal([mensaje]);
      return;
    }
    setErrorLocal(null);
    void consultar({
      periodo,
      valor,
      ...(estado ? { estado } : {}),
      ...(esOperador && areaId ? { areaId } : {}),
    });
  }

  const etiquetaValor = NOMBRES_PERIODO[periodo];
  const destacado = reporte?.filtros.estado ?? null;
  const filas: Array<{ clave: string; nombre: string; cantidad: number; destacada: boolean }> =
    reporte
      ? [
          { clave: 'TOTAL', nombre: 'Total', cantidad: reporte.total, destacada: false },
          ...ESTADOS_PUBLICOS.map((s) => ({
            clave: s,
            nombre: NOMBRES_DE_ESTADO_PUBLICO[s],
            cantidad: reporte.porEstado[s],
            destacada: destacado === s,
          })),
          {
            clave: 'PENDIENTES',
            nombre: 'Pendientes',
            cantidad: reporte.pendientes,
            destacada: false,
          },
        ]
      : [];

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Reportes</h1>
        <p className="ayuda">
          Cuántos expedientes ingresaron en el periodo y cuántos hay en cada estado.
        </p>

        <form className="filtros" noValidate onSubmit={enviar} aria-label="Filtros del reporte">
          <div>
            <label htmlFor="r-periodo">Periodo</label>
            <select
              id="r-periodo"
              value={periodo}
              onChange={(e) => cambiarPeriodo(e.target.value as TipoPeriodo)}
            >
              {(Object.keys(NOMBRES_PERIODO) as TipoPeriodo[]).map((p) => (
                <option key={p} value={p}>
                  {NOMBRES_PERIODO[p]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="r-valor">{etiquetaValor}</label>
            {periodo === 'ANIO' ? (
              <input
                id="r-valor"
                type="number"
                inputMode="numeric"
                min={ANIO_MINIMO}
                max={ANIO_MAXIMO}
                step={1}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            ) : (
              <input
                id="r-valor"
                type={periodo === 'DIA' ? 'date' : 'month'}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            )}
          </div>
          <div>
            <label htmlFor="r-estado">Estado</label>
            <select
              id="r-estado"
              value={estado}
              onChange={(e) => setEstado(e.target.value as EstadoPublico | '')}
            >
              <option value="">Todos</option>
              {ESTADOS_PUBLICOS.map((s) => (
                <option key={s} value={s}>
                  {NOMBRES_DE_ESTADO_PUBLICO[s]}
                </option>
              ))}
            </select>
          </div>
          {esOperador && (
            <div>
              <label htmlFor="r-area">Área</label>
              <select id="r-area" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                <option value="">Todo el sistema</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <button type="submit" disabled={cargando}>
              Consultar
            </button>
          </div>
        </form>

        {errorLocal && <MensajeError error={errorLocal} />}
        <MensajeError error={error} />

        {reporte && (
          <section aria-label="Resultado del reporte">
            <p className="aviso">{reporte.avisoEstadoActual}</p>
            <p className="ayuda">
              {reporte.alcance.tipo === 'AREA'
                ? `Expedientes de ${reporte.alcance.areaNombre ?? 'el área'}`
                : 'Todo el sistema'}
              {' · '}
              {NOMBRES_PERIODO[reporte.periodo.tipo]} {reporte.periodo.valor}
            </p>
            <table className="tabla">
              <caption className="solo-lectores">
                Expedientes por estado actual, según su fecha de ingreso
              </caption>
              <thead>
                <tr>
                  <th scope="col">Estado actual</th>
                  <th scope="col">Expedientes</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr
                    key={f.clave}
                    aria-current={f.destacada ? 'true' : undefined}
                    className={f.destacada ? 'destacado' : undefined}
                  >
                    <th scope="row">{f.nombre}</th>
                    <td>{f.cantidad}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ayuda">Generado el {fechaHora.format(new Date(reporte.generadoEn))}</p>
          </section>
        )}
        {acciones}
      </main>
    </div>
  );
}
