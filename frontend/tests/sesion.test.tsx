// T051 — Componentes InicioSesion (mensaje genérico ante un fallo, FR-006) y CambioContrasena
// (motivos de rechazo y mínimo, FR-033).
import { jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiSesion, type SesionActual } from '../src/api/sesion';
import CambioContrasena from '../src/paginas/CambioContrasena';
import InicioSesion from '../src/paginas/InicioSesion';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const sesion: SesionActual = {
  usuario: {
    id: '0193a5c2-0000-7000-8000-000000000001',
    nombreUsuario: 'admin.ti',
    nombreCompleto: 'Administrador de TI',
    rol: 'ADMINISTRADOR_SISTEMA',
    area: { id: '0193a5c2-0000-7000-8000-0000000000a1', nombre: 'Tecnologías de la Información' },
  },
  debeCambiarContrasena: true,
};

function contexto(cambios: Partial<ValorSesion> = {}): ValorSesion {
  return {
    estado: 'anonimo',
    sesion: null,
    iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
    cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
    recargar: jest.fn<ValorSesion['recargar']>(),
    ...cambios,
  };
}

function montar(pagina: React.ReactNode, valor: ValorSesion, ruta: string) {
  return render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path={ruta} element={pagina} />
          <Route path="/" element={<p>Página de inicio</p>} />
          <Route path="/cambiar-contrasena" element={<p>Página de cambio</p>} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

describe('InicioSesion', () => {
  async function ingresar(usuario: string, clave: string) {
    await userEvent.type(screen.getByLabelText('Usuario'), usuario);
    await userEvent.type(screen.getByLabelText('Contraseña'), clave);
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
  }

  test('ante cualquier fallo muestra un mensaje genérico, sin decir si el usuario existe', async () => {
    const valor = contexto({
      iniciarSesion: jest
        .fn<ValorSesion['iniciarSesion']>()
        .mockRejectedValue(
          new ErrorApi(401, { status: 401, codigo: 'CREDENCIALES_INVALIDAS', detail: 'x' }),
        ),
    });
    montar(<InicioSesion />, valor, '/iniciar-sesion');
    await ingresar('alguien', 'una clave cualquiera');
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos.');
    expect(valor.iniciarSesion).toHaveBeenCalledWith('alguien', 'una clave cualquiera');
  });

  test('ante el límite por IP pide esperar', async () => {
    const valor = contexto({
      iniciarSesion: jest
        .fn<ValorSesion['iniciarSesion']>()
        .mockRejectedValue(new ErrorApi(429, { status: 429 })),
    });
    montar(<InicioSesion />, valor, '/iniciar-sesion');
    await ingresar('alguien', 'una clave cualquiera');
    expect(await screen.findByRole('alert')).toHaveTextContent(/espere unos minutos/i);
  });

  test('si debe cambiar la contraseña, lleva a la página de cambio', async () => {
    const valor = contexto({
      iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>().mockResolvedValue(sesion),
    });
    montar(<InicioSesion />, valor, '/iniciar-sesion');
    await ingresar('admin.ti', 'la contraseña asignada');
    expect(await screen.findByText('Página de cambio')).toBeInTheDocument();
  });
});

describe('CambioContrasena', () => {
  // En ESM no hay jest.mock con elevación: se espía el método del objeto de la API.
  const cambiar = jest.spyOn(apiSesion, 'cambiarContrasena');

  beforeEach(() => cambiar.mockReset());
  afterAll(() => cambiar.mockRestore());

  async function enviar(actual: string, nueva: string, repetida = nueva) {
    await userEvent.type(screen.getByLabelText('Contraseña actual'), actual);
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), nueva);
    await userEvent.type(screen.getByLabelText('Repita la contraseña nueva'), repetida);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  }

  test('explica que el cambio es obligatorio cuando la contraseña fue asignada', () => {
    montar(
      <CambioContrasena />,
      contexto({ estado: 'autenticado', sesion }),
      '/cambiar-contrasena',
    );
    expect(
      screen.getByText(/debe cambiar la contraseña que le asignó el administrador/i),
    ).toBeInTheDocument();
  });

  test('muestra cada motivo de rechazo y el mínimo que indica el servidor', async () => {
    cambiar.mockRejectedValue(
      new ErrorApi(422, {
        status: 422,
        codigo: 'CONTRASENA_RECHAZADA',
        motivos: ['MUY_CORTA', 'IGUAL_AL_USUARIO'],
        minimo: 15,
      }),
    );
    montar(
      <CambioContrasena />,
      contexto({ estado: 'autenticado', sesion }),
      '/cambiar-contrasena',
    );
    await enviar('la contraseña asignada', 'admin.ti1');
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('al menos 15 caracteres');
    expect(alerta).toHaveTextContent('No debe contener su nombre de usuario');
  });

  test('no envía nada si la repetición no coincide', async () => {
    montar(
      <CambioContrasena />,
      contexto({ estado: 'autenticado', sesion }),
      '/cambiar-contrasena',
    );
    await enviar('la contraseña asignada', 'una frase larga y nueva', 'otra frase distinta');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Las contraseñas nuevas no coinciden.',
    );
    expect(cambiar).not.toHaveBeenCalled();
  });

  test('si el cambio se acepta, recarga la sesión y va al inicio', async () => {
    cambiar.mockResolvedValue(undefined);
    const valor = contexto({
      estado: 'autenticado',
      sesion,
      recargar: jest.fn<ValorSesion['recargar']>().mockResolvedValue(undefined),
    });
    montar(<CambioContrasena />, valor, '/cambiar-contrasena');
    await enviar('la contraseña asignada', 'una frase larga y nueva');
    expect(await screen.findByText('Página de inicio')).toBeInTheDocument();
    expect(cambiar).toHaveBeenCalledWith('la contraseña asignada', 'una frase larga y nueva');
    expect(valor.recargar).toHaveBeenCalled();
  });
});
