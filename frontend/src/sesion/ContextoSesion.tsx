/**
 * Proveedor de la sesión (T067). Al cargar la aplicación pregunta al servidor por la sesión
 * vigente (la cookie es HttpOnly: JavaScript no puede leerla, solo el servidor sabe si vale).
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorApi } from '../api/cliente';
import { apiSesion, type SesionActual } from '../api/sesion';
import { ContextoSesion, type ValorSesion } from './contexto';

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<ValorSesion['estado']>('cargando');
  const [sesion, setSesion] = useState<SesionActual | null>(null);

  const aplicar = useCallback((nueva: SesionActual | null) => {
    setSesion(nueva);
    setEstado(nueva ? 'autenticado' : 'anonimo');
  }, []);

  const recargar = useCallback(async () => {
    try {
      aplicar(await apiSesion.obtener());
    } catch (error) {
      if (error instanceof ErrorApi && error.status === 401) aplicar(null);
      else throw error;
    }
  }, [aplicar]);

  // Al abrir la aplicación: ¿hay una sesión vigente? El estado cambia al llegar la respuesta.
  useEffect(() => {
    let vigente = true;
    apiSesion.obtener().then(
      (actual) => {
        if (vigente) aplicar(actual);
      },
      () => {
        if (vigente) aplicar(null);
      },
    );
    return () => {
      vigente = false;
    };
  }, [aplicar]);

  const iniciarSesion = useCallback(
    async (nombreUsuario: string, contrasena: string) => {
      const nueva = await apiSesion.iniciar(nombreUsuario, contrasena);
      aplicar(nueva);
      return nueva;
    },
    [aplicar],
  );

  const cerrarSesion = useCallback(async () => {
    try {
      await apiSesion.cerrar();
    } finally {
      aplicar(null);
    }
  }, [aplicar]);

  const valor = useMemo<ValorSesion>(
    () => ({ estado, sesion, iniciarSesion, cerrarSesion, recargar }),
    [estado, sesion, iniciarSesion, cerrarSesion, recargar],
  );

  return <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>;
}
