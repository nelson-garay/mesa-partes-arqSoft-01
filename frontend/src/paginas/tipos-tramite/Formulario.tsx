/**
 * Formulario de tipos de trámite (T126; FR-021 a FR-023, H5-E1 a H5-E4).
 * - Sin id (`/administracion/tipos-tramite/nuevo`): registra un tipo con su versión 1 de
 *   condiciones: cero o más requisitos, costo en soles o "gratuito", plazo en días hábiles y un
 *   área destino activa. Indica a la vez todo lo que falta (H5-E2).
 * - Con id: la ficha. Cambia el nombre (no crea una versión), registra nuevas condiciones (rigen
 *   desde ahora; las anteriores se conservan con su vigencia) y activa o desactiva el tipo.
 * Cada modificación envía la versión leída (If-Match); ante un 412 se ofrece recargar (D6).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { apiAreas, type Area } from '../../api/areas';
import {
  apiTiposTramite,
  NOMBRES_DE_ESTADO_TIPO,
  textoDelCosto,
  type Condiciones,
  type EntradaCondiciones,
  type TipoTramite,
} from '../../api/tipos-tramite';
import Cabecera from '../../componentes/Cabecera';
import ConfirmarAccion from '../../componentes/ConfirmarAccion';
import MensajeError from '../../componentes/MensajeError';
import { RUTA_TIPOS_TRAMITE } from '../../sesion/Guardas';

// Los mismos mensajes que el servidor (domain/condiciones-tipo-tramite.ts).
const MENSAJE_NOMBRE = 'El nombre del tipo de trámite debe tener de 3 a 200 caracteres.';
const MENSAJE_REQUISITO = 'Cada requisito debe tener de 1 a 500 caracteres; quite los vacíos.';
const MENSAJE_COSTO =
  'El costo debe ser un monto en soles mayor o igual a cero, con hasta dos decimales (0 = gratuito).';
const MENSAJE_PLAZO = 'El plazo debe ser un número entero de días hábiles, de 1 a 365.';
const MENSAJE_AREA = 'Elija el área destino.';
const FORMATO_COSTO = /^\d{1,8}(\.\d{1,2})?$/;

interface EstadoCondiciones {
  requisitos: string[];
  gratuito: boolean;
  costo: string;
  plazo: string;
  areaId: string;
}

const CONDICIONES_VACIAS: EstadoCondiciones = {
  requisitos: [],
  gratuito: false,
  costo: '',
  plazo: '',
  areaId: '',
};

function desdeCondiciones(c: Condiciones): EstadoCondiciones {
  return {
    requisitos: [...c.requisitos],
    gratuito: c.gratuito,
    costo: c.gratuito ? '' : c.costo,
    plazo: String(c.plazoDiasHabiles),
    areaId: c.areaDestino.id,
  };
}

function nombreValido(nombre: string): boolean {
  const largo = [...nombre.trim()].length;
  return largo >= 3 && largo <= 200;
}

/** Valida y convierte; devuelve los errores para mostrarlos todos a la vez (H5-E2). */
function aEntrada(e: EstadoCondiciones): { entrada?: EntradaCondiciones; errores: string[] } {
  const errores: string[] = [];
  const requisitos = e.requisitos.map((r) => r.trim());
  if (requisitos.some((r) => r.length < 1 || r.length > 500)) errores.push(MENSAJE_REQUISITO);
  const costoTexto = e.gratuito ? '0' : e.costo.trim();
  if (!FORMATO_COSTO.test(costoTexto)) errores.push(MENSAJE_COSTO);
  const plazo = Number(e.plazo);
  if (e.plazo.trim() === '' || !Number.isInteger(plazo) || plazo < 1 || plazo > 365) {
    errores.push(MENSAJE_PLAZO);
  }
  if (!e.areaId) errores.push(MENSAJE_AREA);
  if (errores.length > 0) return { errores };
  const [enteros, decimales = ''] = costoTexto.split('.');
  return {
    errores,
    entrada: {
      requisitos,
      costo: `${Number(enteros)}.${decimales.padEnd(2, '0')}`,
      plazoDiasHabiles: plazo,
      areaDestinoId: e.areaId,
    },
  };
}

/** Editor de condiciones: requisitos opcionales, costo o "gratuito", plazo y área destino. */
function EditorCondiciones({
  valor,
  alCambiar,
  areas,
  areaActual,
}: {
  valor: EstadoCondiciones;
  alCambiar: (valor: EstadoCondiciones) => void;
  areas: Area[];
  /** El área destino vigente, aunque ya no esté activa. */
  areaActual?: { id: string; nombre: string };
}) {
  const cambiar = (cambio: Partial<EstadoCondiciones>) => alCambiar({ ...valor, ...cambio });
  const opciones =
    areaActual && !areas.some((a) => a.id === areaActual.id)
      ? [...areas, { ...areaActual, nombre: `${areaActual.nombre} (desactivada)` }]
      : areas;

  return (
    <>
      <fieldset className="requisitos">
        <legend>Requisitos (opcionales)</legend>
        {valor.requisitos.length === 0 && <p className="ayuda">Sin requisitos.</p>}
        {valor.requisitos.map((requisito, i) => (
          <div key={i} className="requisito">
            <label htmlFor={`requisito-${i}`}>Requisito {i + 1}</label>
            <input
              id={`requisito-${i}`}
              value={requisito}
              maxLength={500}
              onChange={(e) =>
                cambiar({
                  requisitos: valor.requisitos.map((r, j) => (j === i ? e.target.value : r)),
                })
              }
            />
            <button
              type="button"
              className="secundario"
              aria-label={`Quitar el requisito ${i + 1}`}
              onClick={() => cambiar({ requisitos: valor.requisitos.filter((_, j) => j !== i) })}
            >
              Quitar
            </button>
          </div>
        ))}
        <button
          type="button"
          className="secundario"
          onClick={() => cambiar({ requisitos: [...valor.requisitos, ''] })}
        >
          Agregar requisito
        </button>
      </fieldset>

      <div className="casilla">
        <input
          id="gratuito"
          type="checkbox"
          checked={valor.gratuito}
          onChange={(e) => cambiar({ gratuito: e.target.checked })}
        />
        <label htmlFor="gratuito">Gratuito</label>
      </div>
      <label htmlFor="costo">Costo en soles</label>
      <input
        id="costo"
        inputMode="decimal"
        placeholder="Por ejemplo, 12.50"
        value={valor.gratuito ? '' : valor.costo}
        disabled={valor.gratuito}
        onChange={(e) => cambiar({ costo: e.target.value })}
      />
      <label htmlFor="plazo">Plazo en días hábiles</label>
      <input
        id="plazo"
        type="number"
        min={1}
        max={365}
        value={valor.plazo}
        onChange={(e) => cambiar({ plazo: e.target.value })}
      />
      <label htmlFor="area-destino">Área destino</label>
      <select
        id="area-destino"
        value={valor.areaId}
        onChange={(e) => cambiar({ areaId: e.target.value })}
      >
        <option value="" disabled>
          Elija un área
        </option>
        {opciones.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nombre}
          </option>
        ))}
      </select>
    </>
  );
}

function Registro({ areas }: { areas: Area[] }) {
  const navegar = useNavigate();
  const [nombre, setNombre] = useState('');
  const [condiciones, setCondiciones] = useState<EstadoCondiciones>(CONDICIONES_VACIAS);
  const [error, setError] = useState<unknown>(null);
  const [enviando, setEnviando] = useState(false);

  async function registrar(evento: FormEvent) {
    evento.preventDefault();
    const { entrada, errores } = aEntrada(condiciones);
    if (!nombreValido(nombre)) errores.unshift(MENSAJE_NOMBRE);
    if (errores.length > 0 || !entrada) {
      setError(errores);
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      const { datos } = await apiTiposTramite.crear({ nombre: nombre.trim(), ...entrada });
      navegar(`${RUTA_TIPOS_TRAMITE}/${datos.id}`, { replace: true });
    } catch (e) {
      setError(e);
      setEnviando(false);
    }
  }

  return (
    <>
      <h1>Nuevo tipo de trámite</h1>
      <p className="ayuda">
        Registre las condiciones según el Manual de Procesos Académicos vigente. Si el trámite no
        tiene costo, marque «Gratuito».
      </p>
      <form onSubmit={(e) => void registrar(e)} noValidate>
        <label htmlFor="nombre-tipo">Nombre del tipo de trámite</label>
        <input
          id="nombre-tipo"
          value={nombre}
          maxLength={200}
          onChange={(e) => setNombre(e.target.value)}
        />
        <EditorCondiciones valor={condiciones} alCambiar={setCondiciones} areas={areas} />
        <MensajeError error={error} />
        <button type="submit" disabled={enviando}>
          Registrar tipo de trámite
        </button>
      </form>
    </>
  );
}

function Ficha({ id, areas }: { id: string; areas: Area[] }) {
  const [tipo, setTipo] = useState<TipoTramite | null>(null);
  const [etag, setEtag] = useState('');
  const [nombre, setNombre] = useState('');
  const [condiciones, setCondiciones] = useState<EstadoCondiciones>(CONDICIONES_VACIAS);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [trabajando, setTrabajando] = useState(false);

  const mostrar = useCallback((datos: TipoTramite, nuevoEtag: string | null) => {
    setTipo(datos);
    setEtag(nuevoEtag ?? `"${datos.version}"`);
    setNombre(datos.nombre);
    setCondiciones(desdeCondiciones(datos.condicionVigente));
  }, []);

  const cargar = useCallback(
    () =>
      apiTiposTramite.obtener(id).then(
        ({ datos, etag: leido }) => {
          mostrar(datos, leido);
          setError(null);
        },
        (e: unknown) => setError(e),
      ),
    [id, mostrar],
  );

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function modificar(accion: () => Promise<string>) {
    setMensaje(null);
    setError(null);
    setTrabajando(true);
    try {
      setMensaje(await accion());
    } catch (e) {
      setError(e);
    } finally {
      setTrabajando(false);
    }
  }

  function guardarNombre(evento: FormEvent) {
    evento.preventDefault();
    if (!nombreValido(nombre)) {
      setMensaje(null);
      setError([MENSAJE_NOMBRE]);
      return;
    }
    void modificar(async () => {
      const r = await apiTiposTramite.renombrar(id, etag, nombre.trim());
      mostrar(r.datos, r.etag);
      return 'Nombre guardado.';
    });
  }

  function registrarCondiciones(evento: FormEvent) {
    evento.preventDefault();
    const { entrada, errores } = aEntrada(condiciones);
    if (!entrada) {
      setMensaje(null);
      setError(errores);
      return;
    }
    void modificar(async () => {
      const r = await apiTiposTramite.cambiarCondiciones(id, etag, entrada);
      mostrar(r.datos, r.etag);
      return `Las nuevas condiciones rigen desde ahora (versión ${r.datos.condicionVigente.numeroVersion}).`;
    });
  }

  async function cambiarEstado() {
    if (!tipo) return;
    const nuevo = tipo.estado === 'ACTIVO' ? 'DESACTIVADO' : 'ACTIVO';
    await modificar(async () => {
      const r = await apiTiposTramite.cambiarEstado(id, etag, nuevo);
      mostrar(r.datos, r.etag);
      return nuevo === 'ACTIVO' ? 'Tipo de trámite activado.' : 'Tipo de trámite desactivado.';
    });
  }

  if (!tipo) {
    return (
      <>
        <MensajeError error={error} />
        {!error && <p className="cargando">Cargando…</p>}
      </>
    );
  }

  const c = tipo.condicionVigente;
  return (
    <>
      <h1>Tipo de trámite {tipo.nombre}</h1>
      <dl className="datos">
        <dt>Estado</dt>
        <dd>{NOMBRES_DE_ESTADO_TIPO[tipo.estado]}</dd>
        <dt>Condiciones vigentes</dt>
        <dd>Versión {c.numeroVersion}</dd>
        <dt>Costo</dt>
        <dd>{textoDelCosto(c)}</dd>
        <dt>Plazo</dt>
        <dd>{c.plazoDiasHabiles} días hábiles</dd>
        <dt>Área destino</dt>
        <dd>{c.areaDestino.nombre}</dd>
        <dt>Requisitos</dt>
        <dd>{c.requisitos.length === 0 ? 'Sin requisitos' : c.requisitos.join('; ')}</dd>
      </dl>
      <p>
        <Link to={`${RUTA_TIPOS_TRAMITE}/${id}/versiones`}>Ver versiones de las condiciones</Link>
      </p>

      {mensaje && (
        <p className="resultado" role="status">
          {mensaje}
        </p>
      )}
      <MensajeError
        error={error}
        alRecargar={() => {
          setMensaje(null);
          void cargar();
        }}
      />

      <section className="seccion">
        <h2>Nombre</h2>
        <form onSubmit={guardarNombre} noValidate>
          <label htmlFor="nombre-tipo">Nombre del tipo de trámite</label>
          <input
            id="nombre-tipo"
            value={nombre}
            maxLength={200}
            onChange={(e) => setNombre(e.target.value)}
          />
          <button type="submit" disabled={trabajando}>
            Guardar nombre
          </button>
        </form>
      </section>

      <section className="seccion">
        <h2>Condiciones</h2>
        <p className="ayuda">
          Las nuevas condiciones rigen desde el momento en que se registran. Las anteriores se
          conservan con su periodo de vigencia, y los trámites ya presentados no cambian.
        </p>
        <form onSubmit={registrarCondiciones} noValidate>
          <EditorCondiciones
            valor={condiciones}
            alCambiar={setCondiciones}
            areas={areas}
            areaActual={c.areaDestino}
          />
          <button type="submit" disabled={trabajando}>
            Registrar nuevas condiciones
          </button>
        </form>
      </section>

      <section className="seccion">
        <h2>Estado</h2>
        {tipo.estado === 'ACTIVO' ? (
          <ConfirmarAccion
            etiqueta="Desactivar tipo de trámite"
            pregunta={`¿Desactivar ${tipo.nombre}?`}
            detalle="Ya no se ofrecerá al presentar un trámite. Sus condiciones y su historial se conservan."
            alConfirmar={cambiarEstado}
            deshabilitado={trabajando}
          />
        ) : (
          <ConfirmarAccion
            etiqueta="Activar tipo de trámite"
            pregunta={`¿Activar ${tipo.nombre}?`}
            detalle="Volverá a ofrecerse al presentar un trámite, si su área destino está activa."
            alConfirmar={cambiarEstado}
            deshabilitado={trabajando}
          />
        )}
      </section>
    </>
  );
}

export default function Formulario() {
  const { id } = useParams();
  const [areas, setAreas] = useState<Area[]>([]);

  useEffect(() => {
    apiAreas.listar('ACTIVA').then(setAreas, () => setAreas([]));
  }, []);

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to={RUTA_TIPOS_TRAMITE}>← Volver a la lista de tipos de trámite</Link>
        </p>
        {id ? <Ficha key={id} id={id} areas={areas} /> : <Registro areas={areas} />}
      </main>
    </div>
  );
}
