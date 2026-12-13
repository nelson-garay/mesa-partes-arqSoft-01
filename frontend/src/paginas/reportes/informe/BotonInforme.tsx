/**
 * Botón «Descargar informe PDF» (007, historia 3; FR-017, FR-021, ADR-022). Solo el Operador lo ve. Se
 * cuelga de `Reporte` por su propiedad `acciones`, sin editar `Reporte.tsx`: por eso toma los filtros
 * del formulario del reporte en pantalla (no del servidor) al momento de pulsar. Si el servidor no pudo
 * dejar el evento de auditoría (503) no hay PDF y se explica; el reporte en pantalla no se toca.
 */
import { useState } from 'react';
import { ErrorApi } from '../../../api/cliente';
import { apiInforme } from '../../../api/informe';
import type { EstadoPublico, FiltrosReporte, TipoPeriodo } from '../../../api/reportes';
import MensajeError from '../../../componentes/MensajeError';
import { useSesion } from '../../../sesion/contexto';

export const TEXTO_AUDITORIA_NO_DISPONIBLE =
  'No se pudo generar el informe porque no se pudo dejar su registro de auditoría. No se descargó nada; intente nuevamente en unos minutos.';

/** Los filtros que el formulario del reporte muestra ahora (ids del formulario de `Reporte.tsx`). */
function filtrosEnPantalla(): FiltrosReporte | null {
  const leer = (id: string) =>
    (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
  const periodo = leer('r-periodo') as TipoPeriodo | '';
  const valor = leer('r-valor');
  if (!periodo || !valor) return null;
  const estado = leer('r-estado') as EstadoPublico | '';
  const areaId = leer('r-area');
  return {
    periodo,
    valor,
    ...(estado ? { estado } : {}),
    ...(areaId ? { areaId } : {}),
  };
}

export default function BotonInforme() {
  const { sesion } = useSesion();
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (sesion?.usuario.rol !== 'OPERADOR_MESA_PARTES') return null;

  async function descargar() {
    const filtros = filtrosEnPantalla();
    if (!filtros) {
      setError(['Elija el periodo del reporte antes de descargar el informe.']);
      return;
    }
    setDescargando(true);
    setError(null);
    try {
      await apiInforme.descargar(filtros);
    } catch (e) {
      setError(e instanceof ErrorApi && e.status === 503 ? [TEXTO_AUDITORIA_NO_DISPONIBLE] : e);
    } finally {
      setDescargando(false);
    }
  }

  return (
    <section aria-label="Informe PDF">
      <p className="ayuda">
        El informe PDF queda registrado en el historial y no es un documento firmado digitalmente.
      </p>
      <button type="button" onClick={() => void descargar()} disabled={descargando}>
        Descargar informe PDF
      </button>
      <MensajeError error={error} />
    </section>
  );
}
