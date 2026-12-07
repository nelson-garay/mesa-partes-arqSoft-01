/**
 * Rutas de la aplicación (T068, T084, T100, T112, T126, T081).
 * Las páginas de usuarios no tienen guarda de rol en la interfaz: si otro rol abre la dirección,
 * el servidor responde 403 y registra ACCESO_DENEGADO (FR-015, quickstart escenario 6), y la
 * página lo informa.
 */
import { Navigate, createBrowserRouter } from 'react-router';
import CambioContrasena from './paginas/CambioContrasena';
import Inicio from './paginas/Inicio';
import InicioSesion from './paginas/InicioSesion';
import FormularioArea from './paginas/areas/Formulario';
import ListaAreas from './paginas/areas/Lista';
import Verificacion from './paginas/historial/Verificacion';
import FormularioTipo from './paginas/tipos-tramite/Formulario';
import ListaTipos from './paginas/tipos-tramite/Lista';
import Versiones from './paginas/tipos-tramite/Versiones';
import Asignaciones from './paginas/usuarios/Asignaciones';
import Formulario from './paginas/usuarios/Formulario';
import Lista from './paginas/usuarios/Lista';
import Catalogo from './paginas/tramites/Catalogo';
import CargoPresentado from './paginas/tramites/CargoPresentado';
import Presentar from './paginas/tramites/Presentar';
import {
  RUTA_AREAS,
  RUTA_CAMBIO_CONTRASENA,
  RUTA_INICIO_SESION,
  RUTA_PORTAL,
  RUTA_TIPOS_TRAMITE,
  RUTA_USUARIOS,
  RUTA_VERIFICACION,
  RequiereRol,
  RequiereSesion,
  SoloSinSesion,
} from './sesion/Guardas';

export const enrutador = createBrowserRouter([
  // Portal del administrado: sin sesión y sin guardas (002, research D12).
  { path: RUTA_PORTAL, element: <Catalogo /> },
  { path: `${RUTA_PORTAL}/presentar`, element: <Presentar /> },
  { path: `${RUTA_PORTAL}/cargo`, element: <CargoPresentado /> },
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
      { path: RUTA_AREAS, element: <ListaAreas /> },
      { path: `${RUTA_AREAS}/nueva`, element: <FormularioArea /> },
      { path: `${RUTA_AREAS}/:id`, element: <FormularioArea /> },
      { path: RUTA_TIPOS_TRAMITE, element: <ListaTipos /> },
      { path: `${RUTA_TIPOS_TRAMITE}/nuevo`, element: <FormularioTipo /> },
      { path: `${RUTA_TIPOS_TRAMITE}/:id`, element: <FormularioTipo /> },
      { path: `${RUTA_TIPOS_TRAMITE}/:id/versiones`, element: <Versiones /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
