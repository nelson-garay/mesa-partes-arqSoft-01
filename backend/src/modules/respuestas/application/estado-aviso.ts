/** Estado del aviso por correo tal como lo ve el área (contracts/openapi.yaml › EnvioDeAviso). */
import type { EstadoDeAviso } from '../domain/notificador.port.js';

export interface AvisoVista {
  estado: 'PENDIENTE' | 'ENVIADO' | 'FALLIDO' | 'SIN_CORREO';
  intentos?: number;
  enviadoEn?: Date | null;
}

/** Sin `envioId` no hubo aviso (el expediente no tiene correo); sin estado leído, PENDIENTE. */
export function avisoDe(envioId: string | null, estados: Map<string, EstadoDeAviso>): AvisoVista {
  if (envioId === null) return { estado: 'SIN_CORREO' };
  const e = estados.get(envioId);
  return e
    ? { estado: e.estado, intentos: e.intentos, enviadoEn: e.enviadoEn }
    : { estado: 'PENDIENTE' };
}
