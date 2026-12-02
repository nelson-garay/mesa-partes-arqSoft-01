/**
 * Versiones de las condiciones de un tipo de trámite (T126; FR-023, SC-008, H5-E3): cada
 * versión con su vigencia, de la más reciente a la más antigua, y la consulta de las condiciones
 * que regían en una fecha y hora dadas (lo que usará un expediente presentado ese día, FR-024).
 * Las fechas se muestran en la hora de Lima.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { apiTiposTramite, textoDelCosto, type Condiciones } from '../../api/tipos-tramite';
import Cabecera from '../../componentes/Cabecera';
import MensajeError from '../../componentes/MensajeError';
import Tabla from '../../componentes/Tabla';
import { RUTA_TIPOS_TRAMITE } from '../../sesion/Guardas';

const FORMATO_FECHA = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});
const fechaHora = (iso: string) => FORMATO_FECHA.format(new Date(iso));
const requisitosDe = (c: Condiciones) =>
  c.requisitos.length === 0 ? 'Sin requisitos' : c.requisitos.join('; ');

function resumen(c: Condiciones): string {
  const costo = c.gratuito ? 'gratuito' : `S/ ${c.costo}`;
  const requisitos = c.requisitos.length === 0 ? 'sin requisitos' : c.requisitos.join('; ');
  return `En esa fecha regía la versión ${c.numeroVersion}: ${costo}, ${requisitos}, ${c.plazoDiasHabiles} días hábiles, ${c.areaDestino.nombre}.`;
}

export default function Versiones() {
  const { id = '' } = useParams();
  const [nombre, setNombre] = useState<string | null>(null);
  const [versiones, setVersiones] = useState<Condiciones[] | null>(null);
  const [fecha, setFecha] = useState('');
  const [resultado, setResultado] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    apiTiposTramite.obtener(id).then(
      ({ datos }) => setNombre(datos.nombre),
      () => setNombre(null),
    );
    apiTiposTramite.versiones(id).then(setVersiones, setError);
  }, [id]);

  async function consultar(evento: FormEvent) {
    evento.preventDefault();
    setResultado(null);
    const momento = new Date(fecha);
    if (fecha === '' || Number.isNaN(momento.getTime())) {
      setError(['Indique la fecha y la hora que quiere consultar.']);
      return;
    }
    setError(null);
    try {
      const [vigente] = await apiTiposTramite.versiones(id, momento.toISOString());
      setResultado(vigente ? resumen(vigente) : 'No había condiciones vigentes en esa fecha.');
    } catch (e) {
      setError(e);
    }
  }

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to={`${RUTA_TIPOS_TRAMITE}/${id}`}>← Volver a la ficha</Link>
        </p>
        <h1>Versiones de las condiciones{nombre ? ` de ${nombre}` : ''}</h1>

        <form className="filtros" onSubmit={(e) => void consultar(e)} noValidate>
          <div>
            <label htmlFor="fecha-consulta">Fecha y hora</label>
            <input
              id="fecha-consulta"
              type="datetime-local"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>
          <button type="submit">Consultar</button>
        </form>
        {resultado && (
          <p className="resultado" role="status">
            {resultado}
          </p>
        )}
        <MensajeError error={error} />

        {versiones && (
          <Tabla<Condiciones>
            titulo="Versiones de las condiciones"
            filas={versiones}
            clave={(c) => c.id}
            columnas={[
              { titulo: 'Versión', celda: (c) => c.numeroVersion },
              { titulo: 'Requisitos', celda: requisitosDe },
              { titulo: 'Costo', celda: textoDelCosto },
              { titulo: 'Plazo', celda: (c) => `${c.plazoDiasHabiles} días hábiles` },
              { titulo: 'Área destino', celda: (c) => c.areaDestino.nombre },
              { titulo: 'Desde', celda: (c) => fechaHora(c.vigenteDesde) },
              {
                titulo: 'Hasta',
                celda: (c) => (c.vigenteHasta ? fechaHora(c.vigenteHasta) : 'Vigente'),
              },
            ]}
          />
        )}
      </main>
    </div>
  );
}
