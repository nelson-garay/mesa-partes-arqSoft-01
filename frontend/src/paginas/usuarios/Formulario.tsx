/**
 * Formulario de usuarios (T100; FR-009 a FR-016, FR-032, H3-E1 a H3-E5).
 * - Sin id (`/administracion/usuarios/nuevo`): crea el usuario con su rol, su área (solo
 *   activas, FR-019) y la contraseña inicial, que deberá cambiar en su primer ingreso.
 * - Con id: la ficha del usuario. Edita el nombre, cambia el rol y el área, lo activa o
 *   desactiva (con confirmación: sus sesiones se cierran) y le reasigna la contraseña.
 * Cada modificación envía la versión leída (If-Match); si otro administrador cambió el registro,
 * el servidor responde 412 y se ofrece recargarlo (research D6).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { apiAreas, type Area } from '../../api/areas';
import { NOMBRES_DE_ROL, type Rol } from '../../api/sesion';
import { apiUsuarios, NOMBRES_DE_ESTADO, type Usuario } from '../../api/usuarios';
import Cabecera from '../../componentes/Cabecera';
import ConfirmarAccion from '../../componentes/ConfirmarAccion';
import MensajeError from '../../componentes/MensajeError';
import { RUTA_USUARIOS } from '../../sesion/Guardas';

/** Las mismas reglas de forma que el servidor (data-model.md › usuario.*). */
const FORMATO_NOMBRE_USUARIO = /^[A-Za-z0-9._-]{3,50}$/;
const limpiarNombre = (nombre: string) => nombre.trim().replace(/\s+/gu, ' ');

function erroresDeForma(datos: { nombreUsuario?: string; nombreCompleto: string }): string[] {
  const errores: string[] = [];
  if (
    datos.nombreUsuario !== undefined &&
    !FORMATO_NOMBRE_USUARIO.test(datos.nombreUsuario.trim())
  ) {
    errores.push(
      'El nombre de usuario debe tener de 3 a 50 caracteres: letras, números, punto, guion o guion bajo.',
    );
  }
  const largo = [...limpiarNombre(datos.nombreCompleto)].length;
  if (largo < 3 || largo > 150) {
    errores.push('El nombre completo debe tener de 3 a 150 caracteres.');
  }
  return errores;
}

function SelectorRol({ valor, alCambiar }: { valor: Rol | ''; alCambiar: (rol: Rol) => void }) {
  return (
    <>
      <label htmlFor="rol">Rol</label>
      <select id="rol" value={valor} onChange={(e) => alCambiar(e.target.value as Rol)} required>
        <option value="" disabled>
          Elija un rol
        </option>
        {Object.entries(NOMBRES_DE_ROL).map(([clave, nombre]) => (
          <option key={clave} value={clave}>
            {nombre}
          </option>
        ))}
      </select>
    </>
  );
}

function SelectorArea({
  areas,
  valor,
  actual,
  alCambiar,
}: {
  areas: Area[];
  valor: string;
  /** El área vigente del usuario, aunque ya no esté activa. */
  actual?: { id: string; nombre: string };
  alCambiar: (id: string) => void;
}) {
  const opciones =
    actual && !areas.some((a) => a.id === actual.id)
      ? [...areas, { ...actual, nombre: `${actual.nombre} (desactivada)` }]
      : areas;
  return (
    <>
      <label htmlFor="area">Área</label>
      <select id="area" value={valor} onChange={(e) => alCambiar(e.target.value)} required>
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

function Creacion({ areas }: { areas: Area[] }) {
  const navegar = useNavigate();
  const [nombreUsuario, setNombreUsuario] = useState('');
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [rol, setRol] = useState<Rol | ''>('');
  const [areaId, setAreaId] = useState('');
  const [clave, setClave] = useState('');
  const [repetida, setRepetida] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [enviando, setEnviando] = useState(false);

  async function crear(evento: FormEvent) {
    evento.preventDefault();
    const errores = erroresDeForma({ nombreUsuario, nombreCompleto });
    if (!rol) errores.push('Elija el rol.');
    if (!areaId) errores.push('Elija el área.');
    if (!clave) errores.push('Escriba la contraseña inicial.');
    else if (clave !== repetida) errores.push('Las contraseñas no coinciden.');
    if (errores.length > 0 || !rol) {
      setError(errores);
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      const { datos } = await apiUsuarios.crear({
        nombreUsuario: nombreUsuario.trim(),
        nombreCompleto: limpiarNombre(nombreCompleto),
        rol,
        areaId,
        contrasenaInicial: clave,
      });
      navegar(`${RUTA_USUARIOS}/${datos.id}`, { replace: true });
    } catch (e) {
      setError(e);
      setEnviando(false);
    }
  }

  return (
    <>
      <h1>Nuevo usuario</h1>
      <p className="ayuda">
        La persona deberá cambiar la contraseña inicial en su primer ingreso. Use una frase larga
        (15 caracteres o más), sin el nombre de usuario ni palabras del instituto.
      </p>
      <form onSubmit={(e) => void crear(e)} noValidate>
        <label htmlFor="nombre-usuario">Nombre de usuario</label>
        <input
          id="nombre-usuario"
          value={nombreUsuario}
          onChange={(e) => setNombreUsuario(e.target.value)}
          autoComplete="off"
          maxLength={50}
        />
        <label htmlFor="nombre-completo">Nombre completo</label>
        <input
          id="nombre-completo"
          value={nombreCompleto}
          onChange={(e) => setNombreCompleto(e.target.value)}
          maxLength={150}
        />
        <SelectorRol valor={rol} alCambiar={setRol} />
        <SelectorArea areas={areas} valor={areaId} alCambiar={setAreaId} />
        <label htmlFor="contrasena-inicial">Contraseña inicial</label>
        <input
          id="contrasena-inicial"
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          autoComplete="new-password"
          maxLength={128}
        />
        <label htmlFor="contrasena-repetida">Repita la contraseña inicial</label>
        <input
          id="contrasena-repetida"
          type="password"
          value={repetida}
          onChange={(e) => setRepetida(e.target.value)}
          autoComplete="new-password"
          maxLength={128}
        />
        <MensajeError error={error} />
        <button type="submit" disabled={enviando}>
          Crear usuario
        </button>
      </form>
    </>
  );
}

/** Los dos formularios de la ficha con campos editables: nombre, y rol con área. */
type GrupoDeCampos = 'datos' | 'asignacion';

function Ficha({ id, areas }: { id: string; areas: Area[] }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [etag, setEtag] = useState('');
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [rol, setRol] = useState<Rol | ''>('');
  const [areaId, setAreaId] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [trabajando, setTrabajando] = useState(false);

  // Qué grupo de campos editó la persona sin guardar (T185): `mostrar` no lo pisa.
  const editado = useRef<Record<GrupoDeCampos, boolean>>({ datos: false, asignacion: false });

  /**
   * Muestra lo que devolvió el servidor. Los campos del grupo que se acaba de guardar (o todos, en
   * una recarga explícita) se reemplazan; los de otro grupo que la persona ya editó se conservan.
   */
  const mostrar = useCallback(
    (datos: Usuario, nuevoEtag: string | null, reemplazar: GrupoDeCampos[] = []) => {
      for (const grupo of reemplazar) editado.current[grupo] = false;
      setUsuario(datos);
      setEtag(nuevoEtag ?? `"${datos.version}"`);
      if (!editado.current.datos) setNombreCompleto(datos.nombreCompleto);
      if (!editado.current.asignacion) {
        setRol(datos.rol);
        setAreaId(datos.area.id);
      }
    },
    [],
  );

  /** Lee el usuario (y su versión) del servidor; también tras un 412, para ver los cambios. */
  const cargar = useCallback(
    () =>
      apiUsuarios.obtener(id).then(
        ({ datos, etag: leido }) => {
          // Cargar es reemplazarlo todo: la lectura inicial y "Recargar" tras un 412.
          mostrar(datos, leido, ['datos', 'asignacion']);
          setError(null);
        },
        (e: unknown) => setError(e),
      ),
    [id, mostrar],
  );

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /** Ejecuta una modificación y muestra su resultado o su error. */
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

  function guardarDatos(evento: FormEvent) {
    evento.preventDefault();
    const errores = erroresDeForma({ nombreCompleto });
    if (errores.length > 0) {
      setMensaje(null);
      setError(errores);
      return;
    }
    void modificar(async () => {
      const r = await apiUsuarios.editar(id, etag, {
        nombreCompleto: limpiarNombre(nombreCompleto),
      });
      mostrar(r.datos, r.etag, ['datos']);
      return 'Cambios guardados.';
    });
  }

  function cambiarAsignacion(evento: FormEvent) {
    evento.preventDefault();
    if (!rol || !areaId) return;
    void modificar(async () => {
      const r = await apiUsuarios.cambiarAsignacion(id, etag, { rol, areaId });
      mostrar(r.datos, r.etag, ['asignacion']);
      return 'La nueva asignación rige desde ahora.';
    });
  }

  async function cambiarEstado() {
    if (!usuario) return;
    const nuevo = usuario.estado === 'ACTIVO' ? 'DESACTIVADO' : 'ACTIVO';
    await modificar(async () => {
      const r = await apiUsuarios.cambiarEstado(id, etag, nuevo);
      mostrar(r.datos, r.etag);
      return nuevo === 'ACTIVO' ? 'Usuario activado.' : 'Usuario desactivado.';
    });
  }

  function reasignar(evento: FormEvent) {
    evento.preventDefault();
    void modificar(async () => {
      await apiUsuarios.reasignarContrasena(id, etag, claveNueva);
      setClaveNueva('');
      const r = await apiUsuarios.obtener(id);
      mostrar(r.datos, r.etag);
      return 'Contraseña reasignada. Deberá cambiarla en su próximo ingreso.';
    });
  }

  function recargar() {
    setMensaje(null);
    void cargar();
  }

  if (!usuario) {
    return (
      <>
        <MensajeError error={error} />
        {!error && <p className="cargando">Cargando…</p>}
      </>
    );
  }

  const activo = usuario.estado === 'ACTIVO';
  return (
    <>
      <h1>Usuario {usuario.nombreUsuario}</h1>
      <dl className="datos">
        <dt>Rol</dt>
        <dd>{NOMBRES_DE_ROL[usuario.rol]}</dd>
        <dt>Área</dt>
        <dd>{usuario.area.nombre}</dd>
        <dt>Estado</dt>
        <dd>{NOMBRES_DE_ESTADO[usuario.estado]}</dd>
      </dl>
      {usuario.debeCambiarContrasena && (
        <p className="aviso">Debe cambiar su contraseña en el próximo ingreso.</p>
      )}
      <p>
        <Link
          to={`${RUTA_USUARIOS}/${id}/asignaciones`}
          state={{ nombreUsuario: usuario.nombreUsuario }}
        >
          Ver historial de asignaciones
        </Link>
      </p>

      {mensaje && (
        <p className="resultado" role="status">
          {mensaje}
        </p>
      )}
      <MensajeError error={error} alRecargar={recargar} />

      <section className="seccion">
        <h2>Datos</h2>
        <form onSubmit={guardarDatos} noValidate>
          <label htmlFor="nombre-completo">Nombre completo</label>
          <input
            id="nombre-completo"
            value={nombreCompleto}
            onChange={(e) => {
              editado.current.datos = true;
              setNombreCompleto(e.target.value);
            }}
            maxLength={150}
          />
          <button type="submit" disabled={trabajando}>
            Guardar cambios
          </button>
        </form>
      </section>

      <section className="seccion">
        <h2>Rol y área</h2>
        <p className="ayuda">
          El cambio rige desde ahora; sus actuaciones anteriores conservan el rol y el área que
          tenía al realizarlas.
        </p>
        <form onSubmit={cambiarAsignacion}>
          <SelectorRol
            valor={rol}
            alCambiar={(r) => {
              editado.current.asignacion = true;
              setRol(r);
            }}
          />
          <SelectorArea
            areas={areas}
            valor={areaId}
            actual={usuario.area}
            alCambiar={(a) => {
              editado.current.asignacion = true;
              setAreaId(a);
            }}
          />
          <button type="submit" disabled={trabajando}>
            Cambiar asignación
          </button>
        </form>
      </section>

      <section className="seccion">
        <h2>Estado</h2>
        {activo ? (
          <ConfirmarAccion
            etiqueta="Desactivar usuario"
            pregunta={`¿Desactivar a ${usuario.nombreUsuario}?`}
            detalle="No podrá iniciar sesión. Sus sesiones abiertas se cerrarán de inmediato. Seguirá apareciendo en el historial."
            alConfirmar={cambiarEstado}
            deshabilitado={trabajando}
          />
        ) : (
          <ConfirmarAccion
            etiqueta="Activar usuario"
            pregunta={`¿Activar a ${usuario.nombreUsuario}?`}
            detalle="Podrá volver a iniciar sesión."
            alConfirmar={cambiarEstado}
            deshabilitado={trabajando}
          />
        )}
      </section>

      <section className="seccion">
        <h2>Contraseña</h2>
        <p className="ayuda">
          Si la persona olvidó su contraseña, asígnele una nueva: deberá cambiarla en su próximo
          ingreso y sus sesiones abiertas se cerrarán.
        </p>
        <form onSubmit={reasignar} noValidate>
          <label htmlFor="contrasena-nueva">Contraseña nueva</label>
          <input
            id="contrasena-nueva"
            type="password"
            value={claveNueva}
            onChange={(e) => setClaveNueva(e.target.value)}
            autoComplete="new-password"
            maxLength={128}
          />
          <button type="submit" disabled={trabajando || claveNueva === ''}>
            Reasignar contraseña
          </button>
        </form>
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
          <Link to={RUTA_USUARIOS}>← Volver a la lista de usuarios</Link>
        </p>
        {id ? <Ficha key={id} id={id} areas={areas} /> : <Creacion areas={areas} />}
      </main>
    </div>
  );
}
