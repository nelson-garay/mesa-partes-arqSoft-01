/**
 * Historial de asignaciones de un usuario (T100; FR-012, SC-008): cada rol y área que tuvo, desde
 * cuándo, hasta cuándo y quién la registró, de la más reciente a la más antigua. Las fechas se
 * muestran en la hora de Lima. La consulta queda registrada en el historial (FR-035).
 */
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { NOMBRES_DE_ROL } from '../../api/sesion';
import { apiUsuarios, type Asignacion } from '../../api/usuarios';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { RUTA_USUARIOS } from '../../sesion/Guardas';

const FORMATO_FECHA = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});

const fechaHora = (iso: string) => FORMATO_FECHA.format(new Date(iso));

export default function Asignaciones() {
  const { id = '' } = useParams();
  const ubicacion = useLocation();
  const nombreUsuario = (ubicacion.state as { nombreUsuario?: string } | null)?.nombreUsuario;
  const [historial, setHistorial] = useState<Asignacion[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    apiUsuarios.asignaciones(id).then(setHistorial, setError);
  }, [id]);

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to={`${RUTA_USUARIOS}/${id}`}>← Volver a la ficha</Link>
        </p>
        <h1>
          Historial de asignaciones
          {nombreUsuario ? ` de ${nombreUsuario}` : ''}
        </h1>
        <MensajeError error={error} />
        {historial && (
          <Tabla<Asignacion>
            titulo="Historial de asignaciones"
            filas={historial}
            clave={(a) => a.vigenteDesde}
            columnas={[
              { titulo: 'Rol', celda: (a) => NOMBRES_DE_ROL[a.rol] },
              { titulo: 'Área', celda: (a) => a.area.nombre },
              { titulo: 'Desde', celda: (a) => fechaHora(a.vigenteDesde) },
              {
                titulo: 'Hasta',
                celda: (a) => (a.vigenteHasta ? fechaHora(a.vigenteHasta) : 'Vigente'),
              },
              { titulo: 'Registrada por', celda: (a) => a.registradaPor ?? 'Sistema' },
            ]}
          />
        )}
      </main>
    </div>
  );
}
