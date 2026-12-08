/**
 * Clasificación de los errores SMTP (research D7, T039). Solo el rechazo del destinatario es
 * definitivo; un error de autenticación o de conexión afecta a TODOS los envíos, así que se
 * reintenta y se alerta a TI; lo demás es temporal.
 */
export type CausaFalloSmtp = 'DESTINATARIO' | 'CONFIGURACION' | 'TEMPORAL';

interface ErrorSmtp {
  code?: unknown;
  responseCode?: unknown;
  command?: unknown;
  rejected?: unknown;
}

const CODIGOS_CONFIGURACION = new Set([
  'EAUTH',
  'ECONNECTION',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ESOCKET',
  'EDNS',
  'ETLS',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ECONNRESET',
  /** El adaptador lo usa cuando falta la cuenta SMTP (configuración pendiente). */
  'ECONFIG',
]);
const RESPUESTAS_CONFIGURACION = new Set([530, 534, 535, 538]);

export function clasificarErrorSmtp(error: unknown): CausaFalloSmtp {
  if (error === null || typeof error !== 'object') return 'TEMPORAL';
  const e = error as ErrorSmtp;
  const respuesta = typeof e.responseCode === 'number' ? e.responseCode : undefined;
  const comando = typeof e.command === 'string' ? e.command.toUpperCase() : '';
  const rechazados = Array.isArray(e.rejected) ? e.rejected : [];

  // El servidor rechazó la dirección: 5xx en RCPT TO, o la dirección en `rejected` (EENVELOPE).
  if (comando.startsWith('RCPT') && respuesta !== undefined && respuesta >= 500) {
    return 'DESTINATARIO';
  }
  if (e.code === 'EENVELOPE' && rechazados.length > 0) return 'DESTINATARIO';

  if (typeof e.code === 'string' && CODIGOS_CONFIGURACION.has(e.code)) return 'CONFIGURACION';
  if (respuesta !== undefined && RESPUESTAS_CONFIGURACION.has(respuesta)) return 'CONFIGURACION';

  return 'TEMPORAL';
}
