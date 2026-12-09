/** Lo que Derivación le pide a Recepción (T065; research D1 y D14). */
import type { ResumenExpediente } from './resumen-expediente.js';

export interface ConsultaExpedientes {
  obtener(expedienteId: string): Promise<ResumenExpediente | null>;
  /** FR-032: marca como revisado un ingreso virtual que aún no lo esté. */
  marcarRevisadoSiFalta(expedienteId: string, usuarioId: string): Promise<boolean>;
  /** Se fija una sola vez; si ya estaba derivado, ExpedienteYaDerivadoError. */
  marcarDerivado(expedienteId: string, usuarioId: string, en: Date): Promise<void>;
}
