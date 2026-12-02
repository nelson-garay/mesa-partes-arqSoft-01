/**
 * Puerto PlanificadorTareas (T075): encola la verificación a pedido. La tarea diaria y el
 * consumidor los registra la infraestructura (PgBossPlanificador, research D3).
 */
export interface PlanificadorTareas {
  encolarVerificacion(verificacionId: string): Promise<void>;
}
