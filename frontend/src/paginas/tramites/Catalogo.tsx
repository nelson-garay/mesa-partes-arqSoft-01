/**
 * Catálogo público de trámites (FR-001, FR-002, RF04): requisitos, costo y plazo de cada tipo
 * ofrecible, sin sesión y sin datos internos. Desde aquí se empieza a presentar un trámite.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiPublico, type TipoTramitePublico } from '../../api/publico';
import MarcoPortal from '../../componentes/MarcoPortal';
import { textoCosto } from './texto-costo';

export default function Catalogo() {
  const [tipos, setTipos] = useState<TipoTramitePublico[] | null>(null);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    let vigente = true;
    apiPublico
      .tipos()
      .then((t) => vigente && setTipos(t))
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <MarcoPortal>
      <h1>Trámites que puede presentar</h1>
      <p className="subtitulo">
        Elija el trámite, complete sus datos y adjunte sus documentos. No necesita crear una cuenta.
      </p>
      {fallo && (
        <p className="error" role="alert">
          No se pudo cargar el catálogo. Recargue la página.
        </p>
      )}
      {!tipos && !fallo && <p role="status">Cargando…</p>}
      {tipos?.length === 0 && <p>No hay trámites disponibles por ahora.</p>}
      {tipos?.map((t) => (
        <article key={t.id} className="tramite">
          <h2>{t.nombre}</h2>
          <p>Requisitos:</p>
          <ul>
            {t.requisitos.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p>
            Costo: <strong>{textoCosto(t)}</strong>
          </p>
          <p>Plazo de atención: {t.plazoDiasHabiles} días hábiles</p>
          <Link className="boton" to={`/tramites/presentar?tipo=${t.id}`}>
            Presentar este trámite
          </Link>
        </article>
      ))}
      {tipos && (
        <article className="tramite">
          <h2>Otro documento</h2>
          <p>
            Si su documento no corresponde a ninguno de los trámites, preséntelo como otro
            documento.
          </p>
          <Link className="boton secundario" to="/tramites/presentar?tipo=otro">
            Otro documento (fuera del catálogo)
          </Link>
        </article>
      )}
    </MarcoPortal>
  );
}
