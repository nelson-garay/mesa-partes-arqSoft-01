/**
 * Tiempo total de los reintentos de pg-boss 12 (research D7, T039). Con backoff, la espera
 * antes del reintento n es retryDelay · (2ⁿ/2 + 2ⁿ/2 · aleatorio): entre retryDelay·2ⁿ⁻¹ y
 * retryDelay·2ⁿ, acotada por retryDelayMax. Lo confirma con pg-boss real la prueba
 * tests/integration/notificaciones/reintentos-pgboss.test.ts.
 */
export interface ConfigReintentos {
  limite: number;
  esperaSegundos: number;
  esperaMaximaSegundos?: number;
}

export function intervaloTotalReintentos(c: ConfigReintentos): {
  minimoSegundos: number;
  maximoSegundos: number;
} {
  const tope = c.esperaMaximaSegundos ?? Number.POSITIVE_INFINITY;
  let minimoSegundos = 0;
  let maximoSegundos = 0;
  for (let n = 1; n <= c.limite; n += 1) {
    minimoSegundos += Math.min(tope, c.esperaSegundos * 2 ** (n - 1));
    maximoSegundos += Math.min(tope, c.esperaSegundos * 2 ** n);
  }
  return { minimoSegundos, maximoSegundos };
}
