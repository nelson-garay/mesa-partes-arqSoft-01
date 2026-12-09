/**
 * Descarga cuyo acceso YA decidió quien llama (003; ADR-015). Solo para otro módulo, a través de la
 * API pública de Recepción (hoy, Derivación): no aplica la regla de Mesa de Partes, así que ninguna
 * ruta de Recepción debe usarla. La huella y los eventos son los de siempre.
 */
import {
  buscarDocumento,
  entregarDocumento,
  type DependenciasEntrega,
} from './entregar-documento.js';

export class DescargarYaAutorizadoUseCase {
  constructor(private readonly deps: DependenciasEntrega) {}

  async ejecutar(entrada: {
    expedienteId: string;
    documentoId: string;
    /** Por ejemplo `origen: DERIVACION` y sus derivaciones (003, research D12). */
    detalle: Record<string, unknown>;
  }) {
    const d = await buscarDocumento(
      this.deps.expedientes,
      entrada.expedienteId,
      entrada.documentoId,
    );
    return entregarDocumento(this.deps, d, entrada.detalle);
  }
}
