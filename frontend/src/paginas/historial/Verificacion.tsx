/**
 * Verificación de integridad a pedido (T084; FR-029, quickstart escenarios 14 y 15). El
 * Administrador del sistema la pide; el servidor responde 202 y la ejecuta en segundo plano, y
 * esta página consulta su estado hasta que termina: CORRECTA, ALTERADA (con la secuencia
 * afectada) o ERROR.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import {
  apiHistorial,
  ESTADOS_FINALES,
  type Verificacion as VerificacionApi,
} from '../../api/historial';
import Cabecera from '../../componentes/Cabecera';
import { useSesion } from '../../sesion/contexto';

const ESPERA_MS = 1000;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function textoDelResultado(v: VerificacionApi): string {
  switch (v.estado) {
    case 'CORRECTA':
      return `Resultado: CORRECTA. El historial está íntegro (${v.eventosVerificados} eventos verificados).`;
    case 'ALTERADA':
      return `Resultado: ALTERADA. Se detectó una alteración del historial a partir del evento N.º ${v.primeraSecuenciaAfectada ?? '?'}. Los administradores verán la alerta al iniciar sesión.`;
    case 'ERROR':
      return 'Resultado: ERROR. No se pudo confirmar la integridad del historial. Los administradores verán la alerta con el motivo al iniciar sesión.';
    default:
      return 'Verificando el historial…';
  }
}

export default function Verificacion() {
  const { recargar } = useSesion();
  const [verificacion, setVerificacion] = useState<VerificacionApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const montada = useRef(true);

  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);

  async function verificar() {
    setError(null);
    setVerificacion(null);
    setTrabajando(true);
    try {
      let actual = await apiHistorial.solicitarVerificacion();
      setVerificacion(actual);
      while (!ESTADOS_FINALES.includes(actual.estado) && montada.current) {
        await esperar(ESPERA_MS);
        actual = await apiHistorial.obtenerVerificacion(actual.id);
        if (montada.current) setVerificacion(actual);
      }
      // Si terminó con alerta, la sesión la incluye ahora mismo.
      if (montada.current && actual.estado !== 'CORRECTA') await recargar();
    } catch (e) {
      if (!montada.current) return;
      if (e instanceof ErrorApi && e.status === 409) {
        setError('Ya hay una verificación en curso. Espere unos minutos y vuelva a intentarlo.');
      } else {
        setError(e instanceof ErrorApi ? e.message : 'No se pudo verificar el historial.');
      }
    } finally {
      if (montada.current) setTrabajando(false);
    }
  }

  return (
    <div className="pagina">
      <Cabecera />
      <main className="contenido">
        <p>
          <Link to="/">← Volver al inicio</Link>
        </p>
        <h1>Verificación de integridad del historial</h1>
        <p className="ayuda">
          Comprueba que ningún evento del historial haya sido modificado, borrado o insertado por
          fuera del sistema. Además, el sistema la ejecuta automáticamente una vez al día.
        </p>
        <button type="button" onClick={() => void verificar()} disabled={trabajando}>
          Verificar ahora
        </button>
        {verificacion && (
          <p
            role="status"
            className={verificacion.estado === 'CORRECTA' ? 'resultado' : 'resultado aviso'}
          >
            {textoDelResultado(verificacion)}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
