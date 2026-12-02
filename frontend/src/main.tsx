/** Punto de entrada de la SPA (T068). */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './estilos.css';

const raiz = document.getElementById('raiz');
if (raiz === null) {
  throw new Error('No se encontró el elemento #raiz');
}

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
