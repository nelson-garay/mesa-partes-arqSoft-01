// La pantalla de inicio de sesión conserva textos, etiquetas y la acción de envío tras el rediseño.
import { jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import InicioSesion from '../src/paginas/InicioSesion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

function montar(iniciarSesion: ValorSesion['iniciarSesion']) {
  const valor: ValorSesion = {
    estado: 'anonimo',
    sesion: null,
    iniciarSesion,
    cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
    recargar: jest.fn<ValorSesion['recargar']>(),
  };
  render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter>
        <InicioSesion />
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

describe('pantalla de inicio de sesión', () => {
  test('muestra el encabezado, los campos y el botón con sus textos', () => {
    montar(jest.fn<ValorSesion['iniciarSesion']>());
    expect(screen.getByRole('heading', { level: 1, name: 'Mesa de Partes' })).toBeInTheDocument();
    expect(screen.getByLabelText('Usuario')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a la mesa de partes virtual' })).toHaveAttribute(
      'href',
      '/tramites',
    );
    expect(screen.getByRole('link', { name: 'Portal público' })).toHaveAttribute(
      'href',
      '/tramites',
    );
  });

  test('el envío llama a la misma acción con usuario y contraseña', async () => {
    const iniciarSesion = jest.fn<ValorSesion['iniciarSesion']>().mockRejectedValue(new Error('x'));
    montar(iniciarSesion);
    await userEvent.type(screen.getByLabelText('Usuario'), 'admin.ti');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'una clave');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(iniciarSesion).toHaveBeenCalledWith('admin.ti', 'una clave');
  });
});
