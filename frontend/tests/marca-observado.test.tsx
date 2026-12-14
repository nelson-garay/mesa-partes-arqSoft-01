// T087 — «Observado» es una etiqueta de texto, nunca una acción (004, FR-028, FR-030; ADR-028).
// Compatible con bandeja.test.tsx, que busca /observ/i entre los botones de Mesa de Partes.
import { render, screen } from '@testing-library/react';
import MarcaObservado from '../src/componentes/MarcaObservado';

describe('MarcaObservado', () => {
  it('muestra el texto «Observado»', () => {
    render(<MarcaObservado />);
    expect(screen.getByText('Observado')).toBeInTheDocument();
  });

  it('no es un botón, ni un enlace, ni tiene rol de botón', () => {
    const { container } = render(<MarcaObservado />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /observ/i })).not.toBeInTheDocument();
    expect(container.querySelector('button, a, [role="button"], [tabindex]')).toBeNull();
  });
});
