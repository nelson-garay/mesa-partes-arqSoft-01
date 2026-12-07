/**
 * Código del expediente (T048; FR-013, research D4; data-model.md › expediente.codigo).
 * Marcas: {AAAA} = año de recepción en America/Lima; {N…} = correlativo con ceros a la izquierda,
 * tantas posiciones como N. Un número más largo se muestra completo.
 */
const MARCA_ANIO = /\{AAAA\}/g;
const MARCA_NUMERO = /\{(N+)\}/g;

export function formatoCodigoValido(formato: string): boolean {
  return (
    (formato.match(MARCA_ANIO) ?? []).length === 1 &&
    (formato.match(MARCA_NUMERO) ?? []).length === 1
  );
}

export function formatearCodigo(formato: string, anio: number, correlativo: number): string {
  if (!formatoCodigoValido(formato)) {
    throw new Error(`Formato de código inválido: ${formato} (debe tener {AAAA} y {N…})`);
  }
  return formato
    .replace(MARCA_ANIO, String(anio))
    .replace(MARCA_NUMERO, (_, n: string) => String(correlativo).padStart(n.length, '0'));
}
