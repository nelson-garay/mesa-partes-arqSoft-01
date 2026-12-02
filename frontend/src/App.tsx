/** Armazón de la aplicación (T068): proveedor de la sesión y enrutador. */
import { RouterProvider } from 'react-router';
import { enrutador } from './rutas';
import { ProveedorSesion } from './sesion/ContextoSesion';

export default function App() {
  return (
    <ProveedorSesion>
      <RouterProvider router={enrutador} />
    </ProveedorSesion>
  );
}
