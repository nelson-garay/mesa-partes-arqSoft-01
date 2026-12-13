/** Puerto del repositorio de Observaciones (data-model.md › observacion.*, subsanacion.*). */
import type { Observacion } from './observacion.js';

export interface ObservacionConSubsanacion {
  observacion: Observacion;
  /** `null` si la observación sigue vigente; su existencia la cierra (ADR-024). */
  subsanacion: { id: string; recibidaEn: Date } | null;
}

export interface RepositorioObservaciones {
  /** Idempotencia: la observación que ese responsable ya registró con esa clave. */
  buscarPorClave(responsableId: string, clave: string): Promise<Observacion | null>;
  /** La observación del expediente sin subsanar (a lo sumo una), o `null`. */
  vigenteDe(expedienteId: string): Promise<Observacion | null>;
  /** Número de la próxima observación del expediente (1 si no tiene). */
  siguienteNumero(expedienteId: string): Promise<number>;
  /** Lanza `ObservacionYaVigenteError` si la base rechaza la segunda vigente. */
  insertar(observacion: Observacion): Promise<void>;
  /** De la más reciente a la más antigua. */
  deExpediente(expedienteId: string): Promise<ObservacionConSubsanacion[]>;
}
