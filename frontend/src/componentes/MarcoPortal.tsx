/** Marco común de las páginas del portal público (sin sesión; research D12). */
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export default function MarcoPortal({ children }: { children: ReactNode }) {
  return (
    <div className="pagina">
      <header className="cabecera">
        <strong>Mesa de Partes virtual · IES Público Manuel Antonio Hierro Pozo</strong>
        <nav aria-label="Portal">
          <Link to="/seguimiento">Consultar mi trámite</Link>{' '}
          <Link to="/iniciar-sesion">Acceso del personal</Link>
        </nav>
      </header>
      <main className="contenido portal">{children}</main>
    </div>
  );
}
