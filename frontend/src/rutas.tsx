/** Rutas de la aplicación (T068). Las de usuarios, áreas y catálogo llegan en US3 a US5. */
import { Navigate, createBrowserRouter } from 'react-router';
import CambioContrasena from './paginas/CambioContrasena';
import Inicio from './paginas/Inicio';
import InicioSesion from './paginas/InicioSesion';
import {
  RUTA_CAMBIO_CONTRASENA,
  RUTA_INICIO_SESION,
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
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
