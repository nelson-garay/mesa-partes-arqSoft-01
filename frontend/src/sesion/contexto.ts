/** Contexto de la sesión del personal: estado y acciones (lo provee ContextoSesion.tsx). */
import { createContext, useContext } from 'react';
import type { SesionActual } from '../api/sesion';

export interface ValorSesion {
  estado: 'cargando' | 'anonimo' | 'autenticado';
  sesion: SesionActual | null;
  iniciarSesion(nombreUsuario: string, contrasena: string): Promise<SesionActual>;
  cerrarSesion(): Promise<void>;
  /** Vuelve a leer la sesión del servidor (p. ej., después de cambiar la contraseña). */
  recargar(): Promise<void>;
}

export const ContextoSesion = createContext<ValorSesion | null>(null);

export function useSesion(): ValorSesion {
  const valor = useContext(ContextoSesion);
  if (!valor) throw new Error('useSesion debe usarse dentro de <ProveedorSesion>');
  return valor;
}
