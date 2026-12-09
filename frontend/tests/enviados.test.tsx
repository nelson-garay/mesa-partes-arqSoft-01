// T114 — Enviados y recorrido (003, historia 3; H3-E8, FR-027, FR-031): el estado actual de lo que
// el área derivó (con quién y cuándo, o el motivo de la devolución), sin datos del administrado, y
// el recorrido del expediente, completo o solo la actuación del área.
import { jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import {
  apiDerivacion,
  type DerivacionVista,
  type ItemEnviado,
  type RecorridoExpediente,
} from '../src/api/derivacion';
import type { SesionActual } from '../src/api/sesion';
import Recorrido from '../src/componentes/Recorrido';
import Enviados from '../src/paginas/derivacion/Enviados';
import { ContextoSesion, type ValorSesion } from '../src/sesion/contexto';

const MESA = '0193a5c2-0000-7000-8000-0000000000a0';
const SECRETARIA = '0193a5c2-0000-7000-8000-0000000000a1';
const DIRECCION = '0193a5c2-0000-7000-8000-0000000000a2';
const D1 = '0193a5c2-0000-7000-8000-0000000000b1';
const D2 = '0193a5c2-0000-7000-8000-0000000000b2';
const D3 = '0193a5c2-0000-7000-8000-0000000000b3';
const D4 = '0193a5c2-0000-7000-8000-0000000000b4';

const vista = (
  id: string,
  codigo: string,
  extra: Partial<DerivacionVista> = {},
): DerivacionVista => ({
  id,
  operacionId: '0193a5c2-0000-7000-8000-0000000000c0',
  expedienteId: '0193a5c2-0000-7000-8000-0000000000e1',
  expedienteCodigo: codigo,
  areaOrigen: { id: SECRETARIA, nombre: 'Secretaría Académica' },
  areaDestino: { id: DIRECCION, nombre: 'Dirección General' },
  responsable: { nombreUsuario: 'secretaria.uno', rol: 'USUARIO_AREA' },
  creadaEn: '2026-03-02T15:00:00.000Z',
  indicaciones: 'Para su aprobación.',
  finalidad: 'ATENCION',
  esDevolucion: false,
  devuelveId: null,
  derivaDesdeId: null,
  estado: 'PENDIENTE_RECEPCION',
  recibida: null,
  cerrada: null,
  documento: null,
  ...extra,
});
const enviado = (id: string, codigo: string, extra: Partial<ItemEnviado> = {}): ItemEnviado => ({
  ...vista(id, codigo),
  tipoTramite: 'Constancia de estudios',
  claseDocumento: null,
  motivoDevolucion: null,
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

const espia = jest.spyOn(apiDerivacion, 'enviados');
beforeEach(() => espia.mockReset());
afterAll(() => espia.mockRestore());

function Ubicacion() {
  const u = useLocation();
  return <span data-testid="ubicacion">{u.pathname + u.search}</span>;
}

function montar(entrada = '/derivacion/enviados') {
  return render(
    <ContextoSesion.Provider value={valor}>
      <MemoryRouter initialEntries={[entrada]}>
        <Ubicacion />
        <Routes>
          <Route path="/derivacion/enviados" element={<Enviados />} />
        </Routes>
      </MemoryRouter>
    </ContextoSesion.Provider>,
  );
}

describe('Enviados', () => {
  it('muestra el estado actual de cada derivación, con quién y cuándo o el motivo', async () => {
    espia.mockResolvedValue({
      total: 4,
      elementos: [
        enviado(D1, 'EXP-2026-000001'),
        enviado(D2, 'EXP-2026-000002', {
          estado: 'RECIBIDA',
          recibida: { en: '2026-03-03T14:30:00.000Z', por: 'director.uno' },
        }),
        enviado(D3, 'EXP-2026-000003', {
          estado: 'DEVUELTA',
          motivoDevolucion: 'No corresponde a Dirección.',
        }),
        enviado(D4, 'EXP-2026-000004', { estado: 'DERIVADA', finalidad: 'CONOCIMIENTO' }),
      ],
    });
    montar();
    const filas = await screen.findAllByRole('row');
    expect(within(filas[1]!).getByRole('link', { name: 'EXP-2026-000001' })).toHaveAttribute(
      'href',
      `/derivacion/derivaciones/${D1}`,
    );
    expect(within(filas[1]!).getByText('Pendiente de recepción')).toBeInTheDocument();
    expect(within(filas[1]!).getByText('Dirección General')).toBeInTheDocument();
    expect(within(filas[1]!).getByText('Constancia de estudios')).toBeInTheDocument();
    expect(within(filas[2]!).getByText(/Recibida por director\.uno/)).toBeInTheDocument();
    expect(within(filas[3]!).getByText('Devuelta')).toBeInTheDocument();
    expect(within(filas[3]!).getByText(/No corresponde a Dirección\./)).toBeInTheDocument();
    expect(within(filas[4]!).getByText('Derivada')).toBeInTheDocument();
    expect(within(filas[4]!).getByText('Para conocimiento')).toBeInTheDocument();
    // FR-031: ni nombres del administrado ni columnas de documentos.
    expect(screen.queryByText(/Presentado por/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /descargar/i })).not.toBeInTheDocument();
  });

  it('señala una devolución', async () => {
    espia.mockResolvedValue({
      total: 1,
      elementos: [enviado(D1, 'EXP-2026-000001', { esDevolucion: true })],
    });
    montar();
    const filas = await screen.findAllByRole('row');
    expect(within(filas[1]!).getByText('Devolución')).toBeInTheDocument();
  });

  it('los filtros se leen de la dirección y sus cambios quedan en ella', async () => {
    espia.mockResolvedValue({ total: 0, elementos: [] });
    montar('/derivacion/enviados?estado=RECIBIDA&codigo=EXP-2026&desde=2026-03-01');
    await waitFor(() => expect(espia).toHaveBeenCalled());
    expect(espia.mock.calls[0]![0]).toMatchObject({
      estado: 'RECIBIDA',
      codigo: 'EXP-2026',
      desde: '2026-03-01',
    });
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'DEVUELTA');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('estado=DEVUELTA');
    await waitFor(() => expect(espia.mock.calls.at(-1)![0]).toMatchObject({ estado: 'DEVUELTA' }));
    expect(await screen.findByText(/no hay derivaciones/i)).toBeInTheDocument();
  });

  it('dice que va de la más reciente a la más antigua', async () => {
    espia.mockResolvedValue({ total: 0, elementos: [] });
    montar();
    expect(await screen.findByText(/de la más reciente a la más antigua/i)).toBeInTheDocument();
  });
});

describe('Recorrido', () => {
  const completo: RecorridoExpediente = {
    codigo: 'EXP-2026-000001',
    completo: true,
    derivaciones: [
      vista(D1, 'EXP-2026-000001', {
        areaOrigen: { id: MESA, nombre: 'Mesa de Partes' },
        areaDestino: { id: SECRETARIA, nombre: 'Secretaría Académica' },
        responsable: { nombreUsuario: 'operador.uno', rol: 'OPERADOR_MESA_PARTES' },
        indicaciones: 'Atender la solicitud.',
        estado: 'DERIVADA',
        recibida: { en: '2026-03-02T16:00:00.000Z', por: 'secretaria.uno' },
        cerrada: { en: '2026-03-03T15:00:00.000Z', por: 'secretaria.uno', porDerivacionId: D2 },
      }),
      vista(D2, 'EXP-2026-000001', { derivaDesdeId: D1 }),
      vista(D3, 'EXP-2026-000001', {
        esDevolucion: true,
        devuelveId: D2,
        areaOrigen: { id: DIRECCION, nombre: 'Dirección General' },
        areaDestino: { id: SECRETARIA, nombre: 'Secretaría Académica' },
        indicaciones: 'No corresponde a Dirección.',
        finalidad: 'CONOCIMIENTO',
      }),
    ],
  };

  it('lista cada derivación en orden con origen, destino, responsable, finalidad y estado', () => {
    render(<Recorrido recorrido={completo} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByText(/Mesa de Partes/)).toBeInTheDocument();
    expect(within(items[0]!).getByText(/Secretaría Académica/)).toBeInTheDocument();
    expect(within(items[0]!).getByText(/operador\.uno/)).toBeInTheDocument();
    expect(within(items[0]!).getByText('Atender la solicitud.')).toBeInTheDocument();
    expect(within(items[0]!).getByText('Derivada')).toBeInTheDocument();
    expect(within(items[0]!).getByText('Para atención')).toBeInTheDocument();
    expect(within(items[1]!).getByText('Pendiente de recepción')).toBeInTheDocument();
    expect(within(items[2]!).getByText('Devolución')).toBeInTheDocument();
    expect(within(items[2]!).getByText(/Motivo/)).toBeInTheDocument();
    expect(screen.queryByText(/solo se muestra la actuación/i)).not.toBeInTheDocument();
  });

  it('un recorrido parcial avisa que solo muestra la actuación del área', () => {
    render(<Recorrido recorrido={{ ...completo, completo: false }} />);
    expect(screen.getByText(/solo se muestra la actuación de su área/i)).toBeInTheDocument();
  });

  it('sin derivaciones dice que no hay recorrido', () => {
    render(
      <Recorrido recorrido={{ codigo: 'EXP-2026-000001', completo: false, derivaciones: [] }} />,
    );
    expect(screen.getByText(/no hay derivaciones/i)).toBeInTheDocument();
  });
});
