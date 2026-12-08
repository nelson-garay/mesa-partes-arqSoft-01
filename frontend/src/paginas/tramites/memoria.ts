/**
 * La clave de consulta y el token de envío se guardan SOLO en la memoria de la página (nunca en
 * localStorage, sessionStorage ni en el estado del historial del navegador): al recargar, ya no
 * están, y la clave no se vuelve a mostrar (FR-017).
 */
import type { RegistroConClave } from '../../api/publico';

let presentado: RegistroConClave | null = null;

export const guardarCargo = (cargo: RegistroConClave) => {
  presentado = cargo;
};
export const cargoPresentado = () => presentado;
export const olvidarCargo = () => {
  presentado = null;
};
