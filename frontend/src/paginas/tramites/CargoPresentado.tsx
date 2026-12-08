/**
 * Cargo del trámite recién presentado (FR-016, FR-017). El cargo y la clave solo están en la
 * memoria de la página: si se recarga, no se vuelven a mostrar (la clave no se puede recuperar).
 */
import { Link } from 'react-router';
import MarcoPortal from '../../componentes/MarcoPortal';
import VistaCargo from '../../componentes/VistaCargo';
import { cargoPresentado, olvidarCargo } from './memoria';

export default function CargoPresentado() {
  const cargo = cargoPresentado();
  return (
    <MarcoPortal>
      {cargo ? (
        <>
          <h1>Su trámite fue presentado</h1>
          <VistaCargo cargo={cargo} claveConsulta={cargo.claveConsulta} />
          <p>
            <Link to="/tramites" onClick={olvidarCargo}>
              Presentar otro trámite
            </Link>
          </p>
        </>
      ) : (
        <>
          <h1>Cargo no disponible</h1>
          <p>
            Por seguridad, el cargo y la clave se muestran una sola vez. Si ya presentó su trámite,
            revise el cargo que llegó a su correo.
          </p>
          <Link to="/tramites">Volver al catálogo</Link>
        </>
      )}
    </MarcoPortal>
  );
}
