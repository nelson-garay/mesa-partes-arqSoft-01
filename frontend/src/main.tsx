// Punto de entrada PROVISIONAL del esqueleto (Fase 1). Permite compilar la imagen y correr la
// CI; T068 lo reemplaza por el armazón real (App, contexto de sesión y enrutador).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const raiz = document.getElementById('raiz');
if (raiz === null) {
  throw new Error('No se encontró el elemento #raiz');
}

createRoot(raiz).render(
  <StrictMode>
    <main>
      <h1>Sistema de Gestión Documentaria – Mesa de Partes</h1>
      <p>En construcción.</p>
    </main>
  </StrictMode>,
);
