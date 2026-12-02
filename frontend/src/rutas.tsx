/** Rutas de la aplicación (T068, T084). Las de usuarios, áreas y catálogo llegan en US3 a US5. */
import { Navigate, createBrowserRouter } from 'react-router';
import CambioContrasena from './paginas/CambioContrasena';
import Inicio from './paginas/Inicio';
import InicioSesion from './paginas/InicioSesion';
import Verificacion from './paginas/historial/Verificacion';
import {
  RUTA_CAMBIO_CONTRASENA,
  RUTA_INICIO_SESION,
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
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
