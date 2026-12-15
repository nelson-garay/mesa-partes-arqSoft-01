// Campo de contraseña reutilizable: alterna entre ocultar y mostrar sin chocar con getByLabel.
import { jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import CampoContrasena from '../src/componentes/CampoContrasena';

function Prueba({ alCambiar }: { alCambiar?: (v: string) => void }) {
  const [valor, setValor] = useState('');
  return (
    <CampoContrasena
      id="contrasena"
      value={valor}
      autoComplete="current-password"
      onChange={(e) => {
        setValor(e.target.value);
        alCambiar?.(e.target.value);
      }}
    />
  );
}

describe('CampoContrasena', () => {
  test('getByLabel("Contraseña") encuentra un solo elemento: el input', () => {
    render(<Prueba />);
    const campo = screen.getByLabelText('Contraseña');
    expect(campo.tagName).toBe('INPUT');
    expect(screen.getAllByLabelText(/contraseña/i)).toHaveLength(1);
  });

  test('el botón del ojo alterna entre ocultar y mostrar lo escrito', async () => {
    const alCambiar = jest.fn();
    render(<Prueba alCambiar={alCambiar} />);
    const campo = screen.getByLabelText('Contraseña');
    await userEvent.type(campo, 'secreto');
    expect(alCambiar).toHaveBeenLastCalledWith('secreto');
    expect(campo).toHaveAttribute('type', 'password');

    const mostrar = screen.getByRole('button', { name: 'Mostrar lo escrito' });
    expect(mostrar).toHaveAttribute('type', 'button');
    expect(mostrar).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(mostrar);
    expect(campo).toHaveAttribute('type', 'text');
    expect(campo).toHaveValue('secreto');

    const ocultar = screen.getByRole('button', { name: 'Ocultar lo escrito' });
    expect(ocultar).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(ocultar);
    expect(campo).toHaveAttribute('type', 'password');
  });
});
