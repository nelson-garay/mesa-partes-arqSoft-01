/** Puerto ColaEnvios (research D7): encola el id del envío en la transacción vigente. */
export interface ColaEnvios {
  encolar(envioId: string): Promise<void>;
}
