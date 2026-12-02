/**
 * Lista de áreas (T112; FR-017, AC07): todas las áreas con su estado, filtrables. Agregar un área
 * no requiere cambiar el sistema (SC-005). Registrar y editar es del Administrador del sistema;
 * el servidor lo exige (FR-014).
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiAreas, NOMBRES_DE_ESTADO_AREA, type Area, type EstadoArea } from '../../api/areas';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { useSesion } from '../../sesion/contexto';
import { RUTA_AREAS } from '../../sesion/Guardas';

export default function Lista() {
  const { sesion } = useSesion();
  const [estado, setEstado] = useState<EstadoArea | ''>('');
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let vigente = true;
    apiAreas.listar(estado || undefined).then(
      (datos) => {
        if (!vigente) return;
        setAreas(datos);
        setError(null);
      },
      (e: unknown) => {
        if (vigente) setError(e);
      },
    );
    return () => {
      vigente = false;
    };
  }, [estado]);

  const administrador = sesion?.usuario.rol === 'ADMINISTRADOR_SISTEMA';

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Áreas</h1>
        {administrador && (
          <p>
            <Link to={`${RUTA_AREAS}/nueva`} className="boton">
              Nueva área
            </Link>
          </p>
        )}
        <div className="filtros">
          <div>
            <label htmlFor="filtro-estado">Estado</label>
            <select
              id="filtro-estado"
              value={estado}
              onChange={(e) => setEstado(e.target.value as EstadoArea | '')}
            >
              <option value="">Todas</option>
              <option value="ACTIVA">Activas</option>
              <option value="DESACTIVADA">Desactivadas</option>
            </select>
          </div>
        </div>
        <MensajeError error={error} />
        {areas && (
          <Tabla<Area>
            titulo="Áreas"
            filas={areas}
            clave={(a) => a.id}
            vacia="No hay áreas con ese estado."
            columnas={[
              {
                titulo: 'Nombre',
                celda: (a) => <Link to={`${RUTA_AREAS}/${a.id}`}>{a.nombre}</Link>,
              },
              { titulo: 'Estado', celda: (a) => NOMBRES_DE_ESTADO_AREA[a.estado] },
            ]}
          />
        )}
      </main>
    </div>
  );
}
