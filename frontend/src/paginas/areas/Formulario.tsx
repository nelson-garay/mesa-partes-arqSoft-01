/**
 * Formulario de áreas (T112; FR-017 a FR-020, H4-E1 a H4-E4).
 * - Sin id (`/administracion/areas/nueva`): registra un área activa.
 * - Con id: la ficha del área. Renombra y activa o desactiva (con confirmación). Si el área está
 *   en uso, el servidor responde 409 con SOLO las cantidades de usuarios activos y de tipos de
 *   trámite activos que la usan; el aviso enlaza a los listados filtrados para ver quiénes son
 *   (consultas que quedan registradas, FR-035).
 * Cada modificación envía la versión leída (If-Match); ante un 412 se ofrece recargar (D6).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { apiAreas, NOMBRES_DE_ESTADO_AREA, type Area, type UsoArea } from '../../api/areas';
import { ErrorApi } from '../../api/cliente';
import Cabecera from '../../componentes/Cabecera';
import ConfirmarAccion from '../../componentes/ConfirmarAccion';
import MensajeError from '../../componentes/MensajeError';
import { RUTA_AREAS, RUTA_TIPOS_TRAMITE, RUTA_USUARIOS } from '../../sesion/Guardas';

const ERROR_LONGITUD = 'El nombre del área debe tener de 3 a 120 caracteres.';

function nombreValido(nombre: string): boolean {
  const largo = [...nombre.trim()].length;
  return largo >= 3 && largo <= 120;
}

const plural = (n: number, singular: string, varios: string) =>
  `${n} ${n === 1 ? singular : varios}`;

/** El 409 AREA_EN_USO trae las cantidades en `detalle` (contracts › ProblemaAreaEnUso). */
function usoDe(error: unknown): UsoArea | null {
  if (!(error instanceof ErrorApi) || error.problema.codigo !== 'AREA_EN_USO') return null;
  const detalle = error.problema.detalle as Partial<UsoArea> | undefined;
  return {
    usuariosActivos: detalle?.usuariosActivos ?? 0,
    tiposTramiteActivos: detalle?.tiposTramiteActivos ?? 0,
    derivacionesPendientes: detalle?.derivacionesPendientes ?? 0,
  };
}

function AvisoAreaEnUso({ areaId, uso }: { areaId: string; uso: UsoArea }) {
  return (
    <div className="error" role="alert">
      <p>
        No se puede desactivar el área porque está en uso: la usan{' '}
        {plural(uso.usuariosActivos, 'usuario activo', 'usuarios activos')} y{' '}
        {plural(uso.tiposTramiteActivos, 'tipo de trámite activo', 'tipos de trámite activos')}.
        Reasígnelos antes de desactivarla.
      </p>
      {uso.derivacionesPendientes > 0 && (
        <p>
          Además, tiene{' '}
          {plural(
            uso.derivacionesPendientes,
            'derivación pendiente de recibir o atender',
            'derivaciones pendientes de recibir o atender',
          )}
          : el área debe recibirlas, derivarlas o devolverlas primero.
        </p>
      )}
      <ul>
        {uso.usuariosActivos > 0 && (
          <li>
            <Link to={`${RUTA_USUARIOS}?areaId=${areaId}&estado=ACTIVO`}>
              Ver los usuarios activos de esta área
            </Link>
          </li>
        )}
        {uso.tiposTramiteActivos > 0 && (
          <li>
            <Link to={`${RUTA_TIPOS_TRAMITE}?areaDestinoId=${areaId}`}>
              Ver los tipos de trámite con esta área de destino
            </Link>
          </li>
        )}
      </ul>
    </div>
  );
}

function Registro() {
  const navegar = useNavigate();
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [enviando, setEnviando] = useState(false);

  async function registrar(evento: FormEvent) {
    evento.preventDefault();
    if (!nombreValido(nombre)) {
      setError([ERROR_LONGITUD]);
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      const { datos } = await apiAreas.crear(nombre.trim());
      navegar(`${RUTA_AREAS}/${datos.id}`, { replace: true });
    } catch (e) {
      setError(e);
      setEnviando(false);
    }
  }

  return (
    <>
      <h1>Nueva área</h1>
      <p className="ayuda">
        El nombre debe ser único: no se distinguen mayúsculas, tildes ni espacios al inicio o al
        final.
      </p>
      <form onSubmit={(e) => void registrar(e)} noValidate>
        <label htmlFor="nombre-area">Nombre del área</label>
        <input
          id="nombre-area"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={120}
        />
        <MensajeError error={error} />
        <button type="submit" disabled={enviando}>
          Registrar área
        </button>
      </form>
    </>
  );
}

function Ficha({ id }: { id: string }) {
  const [area, setArea] = useState<Area | null>(null);
  const [etag, setEtag] = useState('');
  const [nombre, setNombre] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [trabajando, setTrabajando] = useState(false);

  const mostrar = useCallback((datos: Area, nuevoEtag: string | null) => {
    setArea(datos);
    setEtag(nuevoEtag ?? `"${datos.version}"`);
    setNombre(datos.nombre);
  }, []);

  const cargar = useCallback(
    () =>
      apiAreas.obtener(id).then(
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

  function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!nombreValido(nombre)) {
      setMensaje(null);
      setError([ERROR_LONGITUD]);
      return;
    }
    void modificar(async () => {
      const r = await apiAreas.editar(id, etag, nombre.trim());
      mostrar(r.datos, r.etag);
      return 'Cambios guardados.';
    });
  }

  async function cambiarEstado() {
    if (!area) return;
    const nuevo = area.estado === 'ACTIVA' ? 'DESACTIVADA' : 'ACTIVA';
    await modificar(async () => {
      const r = await apiAreas.cambiarEstado(id, etag, nuevo);
      mostrar(r.datos, r.etag);
      return nuevo === 'ACTIVA' ? 'Área activada.' : 'Área desactivada.';
    });
  }

  if (!area) {
    return (
      <>
        <MensajeError error={error} />
        {!error && <p className="cargando">Cargando…</p>}
      </>
    );
  }

  const uso = usoDe(error);
  return (
    <>
      <h1>Área {area.nombre}</h1>
      <dl className="datos">
        <dt>Estado</dt>
        <dd>{NOMBRES_DE_ESTADO_AREA[area.estado]}</dd>
      </dl>

      {mensaje && (
        <p className="resultado" role="status">
          {mensaje}
        </p>
      )}
      {uso ? (
        <AvisoAreaEnUso areaId={area.id} uso={uso} />
      ) : (
        <MensajeError
          error={error}
          alRecargar={() => {
            setMensaje(null);
            void cargar();
          }}
        />
      )}

      <section className="seccion">
        <h2>Datos</h2>
        <form onSubmit={guardar} noValidate>
          <label htmlFor="nombre-area">Nombre del área</label>
          <input
            id="nombre-area"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={120}
          />
          <button type="submit" disabled={trabajando}>
            Guardar cambios
          </button>
        </form>
      </section>

      <section className="seccion">
        <h2>Estado</h2>
        {area.estado === 'ACTIVA' ? (
          <ConfirmarAccion
            etiqueta="Desactivar área"
            pregunta={`¿Desactivar el área ${area.nombre}?`}
            detalle="Ya no se ofrecerá para asignar usuarios ni como destino de tipos de trámite. Seguirá apareciendo en el historial. Si alguien la usa, el sistema le dirá cuántos."
            alConfirmar={cambiarEstado}
            deshabilitado={trabajando}
          />
        ) : (
          <ConfirmarAccion
            etiqueta="Activar área"
            pregunta={`¿Activar el área ${area.nombre}?`}
            detalle="Volverá a ofrecerse para asignar usuarios y como destino de tipos de trámite."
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
  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to={RUTA_AREAS}>← Volver a la lista de áreas</Link>
        </p>
        {id ? <Ficha key={id} id={id} /> : <Registro />}
      </main>
    </div>
  );
}
