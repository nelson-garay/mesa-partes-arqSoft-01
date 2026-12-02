/** Llamadas a /sesion (contracts/openapi.yaml › SesionActual). */
import { solicitar } from './cliente';
import type { AlertaIntegridad } from './historial';

export type Rol =
  'OPERADOR_MESA_PARTES' | 'USUARIO_AREA' | 'DIRECCION_GENERAL' | 'ADMINISTRADOR_SISTEMA';

export const NOMBRES_DE_ROL: Record<Rol, string> = {
  OPERADOR_MESA_PARTES: 'Operador de Mesa de Partes',
  USUARIO_AREA: 'Usuario de área',
  DIRECCION_GENERAL: 'Dirección General',
  ADMINISTRADOR_SISTEMA: 'Administrador del sistema',
};

export interface SesionActual {
  usuario: {
    id: string;
    nombreUsuario: string;
    nombreCompleto: string;
    rol: Rol;
    area: { id: string; nombre: string };
  };
  debeCambiarContrasena: boolean;
  /** Solo para el Administrador del sistema: alertas de integridad sin revisar (FR-029). */
  alertasIntegridad?: AlertaIntegridad[];
}

export const apiSesion = {
  async iniciar(nombreUsuario: string, contrasena: string): Promise<SesionActual> {
    return (
      await solicitar<SesionActual>('POST', '/sesion', { cuerpo: { nombreUsuario, contrasena } })
    ).datos;
  },
  async obtener(): Promise<SesionActual> {
    return (await solicitar<SesionActual>('GET', '/sesion')).datos;
  },
  async cerrar(): Promise<void> {
    await solicitar('DELETE', '/sesion');
  },
  async cambiarContrasena(contrasenaActual: string, contrasenaNueva: string): Promise<void> {
    await solicitar('PUT', '/sesion/contrasena', { cuerpo: { contrasenaActual, contrasenaNueva } });
  },
};
