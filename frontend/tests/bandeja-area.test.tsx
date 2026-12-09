// T093 — Bandeja del área (003, historia 2; H2-E1, H2-E3, H2-E4, FR-009, FR-010): etiquetas de
// finalidad y estado, filtros en la dirección, sin nombre en las cerradas, confirmar la recepción y
// el aviso cuando otra persona ya actuó (409).
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { ErrorApi } from '../src/api/cliente';
import { apiDerivacion, type ItemBandejaArea } from '../src/api/derivacion';
import type { SesionActual } from '../src/api/sesion';
import BandejaArea from '../src/paginas/derivacion/BandejaArea';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
const D2 = '0193a5c2-0000-7000-8000-0000000000b2';
const D3 = '0193a5c2-0000-7000-8000-0000000000b3';

const item = (
  id: string,
  codigo: string,
  extra: Partial<ItemBandejaArea> = {},
): ItemBandejaArea => ({
  id,
  operacionId: '0193a5c2-0000-7000-8000-0000000000c0',
  expedienteId: '0193a5c2-0000-7000-8000-0000000000e1',
  expedienteCodigo: codigo,
  areaOrigen: { id: MESA, nombre: 'Mesa de Partes' },
  areaDestino: { id: SECRETARIA, nombre: 'Secretaría Académica' },
  responsable: { nombreUsuario: 'operador.uno', rol: 'OPERADOR_MESA_PARTES' },
  creadaEn: '2026-03-02T15:00:00.000Z',
  indicaciones: 'Atender.',
  finalidad: 'ATENCION',
  esDevolucion: false,
  devuelveId: null,
  derivaDesdeId: null,
  estado: 'PENDIENTE_RECEPCION',
  recibida: null,
  cerrada: null,
  documento: null,
  tipoTramite: 'Constancia de estudios',
  claseDocumento: null,
  administrado: 'Ana Quispe',
  ...extra,
});

const sesion: SesionActual = {
  usuario: {
    id: '0193a5c2-0000-7000-8000-0000000000ff',
    nombreUsuario: 'secretaria.uno',
    nombreCompleto: 'Secretaria Uno',
    rol: 'USUARIO_AREA',
    area: { id: SECRETARIA, nombre: 'Secretaría Académica' },
  },
  debeCambiarContrasena: false,
};
const valor: ValorSesion = {
  estado: 'autenticado',
  sesion,
  iniciarSesion: jest.fn<ValorSesion['iniciarSesion']>(),
  cerrarSesion: jest.fn<ValorSesion['cerrarSesion']>(),
  recargar: jest.fn<ValorSesion['recargar']>(),
};

const espias = {
  bandeja: jest.spyOn(apiDerivacion, 'bandeja'),
  confirmar: jest.spyOn(apiDerivacion, 'confirmarRecepcion'),
};

beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockReset();
});
afterAll(() => {
  for (const espia of Object.values(espias)) espia.mockRestore();
});

function Ubicacion() {
  const u = useLocation();
  // Un <span>: un <output> tendría el rol "status" y se confundiría con el aviso de éxito.
  return <span data-testid="ubicacion">{u.pathname + u.search}</span>;
}

function montar(entrada = '/derivacion/bandeja') {
  return render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={[entrada]}>
        <Ubicacion />
        <Routes>
          <Route path="/derivacion/bandeja" element={<BandejaArea />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

test('lista lo pendiente en el orden del servidor con la finalidad como etiqueta y enlaza al detalle', async () => {
  espias.bandeja.mockResolvedValue({
    total: 2,
    elementos: [
      item(D1, 'EXP-2026-000001'),
      item(D2, 'EXP-2026-000002', { finalidad: 'CONOCIMIENTO' }),
    ],
  });
  montar();
  const filas = await screen.findAllByRole('row');
  expect(within(filas[1]!).getByRole('link', { name: 'EXP-2026-000001' })).toHaveAttribute(
    'href',
    `/derivacion/derivaciones/${D1}`,
  );
  expect(within(filas[1]!).getByText('Para atención')).toBeInTheDocument();
  expect(within(filas[2]!).getByText('Para conocimiento')).toBeInTheDocument();
  expect(within(filas[1]!).getByText('Pendiente de recepción')).toBeInTheDocument();
  expect(within(filas[1]!).getByText('Ana Quispe')).toBeInTheDocument();
  expect(within(filas[1]!).getByText('Mesa de Partes')).toBeInTheDocument();
  expect(espias.bandeja.mock.calls[0]![0]).toMatchObject({});
  expect(screen.getByText(/de la más antigua a la más reciente/i)).toBeInTheDocument();
});

test('una cerrada no muestra el nombre del administrado y una devolución se señala', async () => {
  espias.bandeja.mockResolvedValue({
    total: 2,
    elementos: [
      item(D1, 'EXP-2026-000001', { estado: 'DEVUELTA', administrado: null }),
      item(D2, 'EXP-2026-000002', { esDevolucion: true }),
    ],
  });
  montar('/derivacion/bandeja?vista=TODAS');
  const filas = await screen.findAllByRole('row');
  expect(within(filas[1]!).queryByText('Ana Quispe')).not.toBeInTheDocument();
  expect(within(filas[1]!).getByText('Devuelta')).toBeInTheDocument();
  expect(within(filas[2]!).getByText('Devolución')).toBeInTheDocument();
  // Solo las pendientes ofrecen confirmar.
  expect(
    within(filas[1]!).queryByRole('button', { name: /confirmar recepción/i }),
  ).not.toBeInTheDocument();
});

test('los filtros se leen de la dirección y sus cambios quedan en ella', async () => {
  espias.bandeja.mockResolvedValue({ total: 0, elementos: [] });
  montar('/derivacion/bandeja?vista=TODAS&finalidad=CONOCIMIENTO&codigo=EXP-2026');
  await waitFor(() => expect(espias.bandeja).toHaveBeenCalled());
  expect(espias.bandeja.mock.calls[0]![0]).toMatchObject({
    vista: 'TODAS',
    finalidad: 'CONOCIMIENTO',
    codigo: 'EXP-2026',
  });
  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'RECIBIDA');
  expect(screen.getByTestId('ubicacion')).toHaveTextContent('estado=RECIBIDA');
  await waitFor(() =>
    expect(espias.bandeja.mock.calls.at(-1)![0]).toMatchObject({ estado: 'RECIBIDA' }),
  );
  expect(await screen.findByText(/no hay derivaciones/i)).toBeInTheDocument();
});

test('confirma la recepción y vuelve a cargar la bandeja', async () => {
  espias.bandeja.mockResolvedValue({ total: 1, elementos: [item(D1, 'EXP-2026-000001')] });
  espias.confirmar.mockResolvedValue(item(D1, 'EXP-2026-000001', { estado: 'RECIBIDA' }));
  montar();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Confirmar recepción de EXP-2026-000001' }),
  );
  await waitFor(() => expect(espias.confirmar).toHaveBeenCalledWith(D1));
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Se confirmó la recepción de EXP-2026-000001.',
  );
  expect(espias.bandeja).toHaveBeenCalledTimes(2);
});

test('si otra persona ya actuó (409), avisa con el estado actual', async () => {
  espias.bandeja.mockResolvedValue({ total: 1, elementos: [item(D3, 'EXP-2026-000003')] });
  espias.confirmar.mockRejectedValue(
    new ErrorApi(409, {
      status: 409,
      codigo: 'DERIVACION_CAMBIO_ESTADO',
      detail: 'Otra persona ya actuó sobre esta derivación. Vuelva a cargarla.',
      estadoActual: 'RECIBIDA',
    }),
  );
  montar();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Confirmar recepción de EXP-2026-000003' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Otra persona ya actuó sobre esta derivación. Ahora está: Recibida.',
  );
});
