/**
 * Rutas de la aplicación (T068, T084, T100). Las de áreas y catálogo llegan en US4 y US5.
 * Las páginas de usuarios no tienen guarda de rol en la interfaz: si otro rol abre la dirección,
 * el servidor responde 403 y registra ACCESO_DENEGADO (FR-015, quickstart escenario 6), y la
 * página lo informa.
 */
import { Navigate, createBrowserRouter } from 'react-router';
import CambioContrasena from './paginas/CambioContrasena';
import Inicio from './paginas/Inicio';
import InicioSesion from './paginas/InicioSesion';
import Verificacion from './paginas/historial/Verificacion';
import Asignaciones from './paginas/usuarios/Asignaciones';
import Formulario from './paginas/usuarios/Formulario';
import Lista from './paginas/usuarios/Lista';
import {
  RUTA_CAMBIO_CONTRASENA,
  RUTA_INICIO_SESION,
  RUTA_USUARIOS,
  RUTA_VERIFICACION,
  RequiereRol,
  RequiereSesion,
  SoloSinSesion,
} from './sesion/Guardas';

export const enrutador = createBrowserRouter([
  {
    element: <SoloSinSesion />,
    children: [{ path: RUTA_INICIO_SESION, element: <InicioSesion /> }],
  },
  {
    element: <RequiereSesion />,
    children: [
      { path: '/', element: <Inicio /> },
      { path: RUTA_CAMBIO_CONTRASENA, element: <CambioContrasena /> },
      {
        element: <RequiereRol roles={['ADMINISTRADOR_SISTEMA']} />,
        children: [{ path: RUTA_VERIFICACION, element: <Verificacion /> }],
      },
      { path: RUTA_USUARIOS, element: <Lista /> },
      { path: `${RUTA_USUARIOS}/nuevo`, element: <Formulario /> },
      { path: `${RUTA_USUARIOS}/:id`, element: <Formulario /> },
      { path: `${RUTA_USUARIOS}/:id/asignaciones`, element: <Asignaciones /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
